"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { spawn } = require("node:child_process"), path = require("node:path"), readline = require("node:readline");

function client(service) {
  const child = spawn(process.execPath, [path.join(__dirname, "fixture-gateway.js"), service]);
  const pending = new Map(), waiting = [], forms = [];
  const lines = readline.createInterface({ input: child.stdout });
  let seq = 0;
  const send = message => child.stdin.write(JSON.stringify({ jsonrpc: "2.0", ...message }) + "\n");
  lines.on("line", line => {
    const r = JSON.parse(line);
    if (r.method === "elicitation/create") {
      if (waiting.length) waiting.shift()(r); else forms.push(r);
      return;
    }
    const p = pending.get(r.id);
    if (p) { clearTimeout(p.timer); pending.delete(r.id); p.resolve(r); }
  });
  function begin(method, params) {
    const id = ++seq;
    const result = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("MCP test timeout")), 3000);
      pending.set(id, { resolve, timer }); send({ id, method, params });
    });
    return { id, result };
  }
  const rpc = (method, params) => begin(method, params).result;
  function tool(name, args = {}) {
    const call = begin("tools/call", { name: service + "_" + name, arguments: args });
    return { id: call.id, result: call.result.then(r => {
      const raw = r.result;
      let data; try { data = JSON.parse(raw.content[0].text); } catch { data = { error: raw.content[0].text }; }
      return { ...data, isError: raw.isError === true };
    }) };
  }
  return { rpc, tool, send, form: () => forms.length ? Promise.resolve(forms.shift()) : new Promise(resolve => waiting.push(resolve)),
    close: () => { child.kill(); lines.close(); for (const p of pending.values()) clearTimeout(p.timer); } };
}

for (const service of ["ads", "analytics", "merchant"]) test(service + ": diagnostic form and apply outcomes use no Google transport", async () => {
  const c = client(service);
  try {
    await c.rpc("initialize", { protocolVersion: "2025-11-25", capabilities: { elicitation: { form: {} } } });
    const cases = [
      [{ result: { action: "accept", content: {} } }, "confirmation_accepted", false],
      [{ result: { action: "decline", content: null } }, "declined", false],
      [{ result: { action: "cancel", content: null } }, "cancelled", false],
      [{ error: { code: -32602, message: "Unsupported schema" } }, "confirmation_error", true],
      [{ result: {} }, "confirmation_error", true],
      [null, "confirmation_timed_out", true],
    ];
    for (const [response, state, isError] of cases) {
      const call = c.tool("test_confirmation"), form = await c.form();
      assert.equal(form.params.mode, "form");
      assert.deepEqual(form.params.requestedSchema, { type: "object", properties: {} });
      assert(form.params.message.includes("Жодних змін"));
      if (response) c.send({ id: form.id, ...response });
      const result = await call.result;
      assert.equal(result.state, state); assert.equal(result.remote_changes, false);
      assert.equal(result.diagnostic, true); assert.equal(result.isError, isError);
      // A late answer to a finished confirmation has no permission to execute anything.
      c.send({ id: form.id, result: { action: "accept" } });
    }
    const call = c.tool("test_confirmation"), form = await c.form();
    c.send({ method: "notifications/cancelled", params: { requestId: call.id, reason: "Turn cancelled" } });
    const cancelled = await call.result;
    assert.equal(cancelled.state, "cancelled");
    assert.equal(cancelled.confirmation.reason, "request_cancelled");
    c.send({ id: form.id, result: { action: "accept" } });

    // Unrelated cancellation must not turn this valid decision into a cancellation.
    const other = c.tool("test_confirmation"), otherForm = await c.form();
    c.send({ method: "notifications/cancelled", params: { requestId: -1 } });
    c.send({ id: otherForm.id, result: { action: "accept" } });
    assert.equal((await other.result).state, "confirmation_accepted");

    const busy = c.tool("test_confirmation"), busyForm = await c.form();
    const second = await c.tool("test_confirmation").result;
    assert.equal(second.state, "confirmation_error");
    assert.equal(second.confirmation.reason, "another_confirmation_pending");
    c.send({ id: busyForm.id, result: { action: "cancel" } });
    assert.equal((await busy.result).state, "cancelled");

    for (const [response, state] of [
      [{ result: { action: "decline" } }, "declined"],
      [{ result: { action: "cancel" } }, "cancelled"],
      [{ error: { code: -32603 } }, "confirmation_error"],
      [{ result: { action: "unknown" } }, "confirmation_error"],
      [null, "confirmation_timed_out"],
      [{ result: { action: "accept" } }, "completed"],
    ]) {
      const plan = await c.tool("prepare_change", { summary: "Fixture only", requests: [{ api: "googleads", version: "fixture", method: "fixture.mutate", body: { exactValue: 42 } }] }).result;
      const applying = c.tool("apply_change", { plan_id: plan.id }), approval = await c.form();
      c.send({ id: "forged", result: { action: "accept" } });
      assert.equal((await c.tool("change_status", { plan_id: plan.id }).result).state, "awaiting_confirmation");
      if (response) c.send({ id: approval.id, ...response });
      const result = await applying.result;
      assert.equal(result.state, state);
      if (state === "completed") assert.equal(result.results[0].data.sent, 1);
      else assert.equal(result.remote_changes, false);
      assert.equal((await c.tool("change_status", { plan_id: plan.id }).result).state, state);
      assert.equal((await c.tool("apply_change", { plan_id: plan.id }).result).isError, true);
    }
  } finally { c.close(); }
});

test("2025-06-18 confirmation uses the supported minimal schema", async () => {
  const c = client("ads");
  try {
    await c.rpc("initialize", { protocolVersion: "2025-06-18", capabilities: { elicitation: {} } });
    const call = c.tool("test_confirmation"), form = await c.form();
    assert.equal(form.params.mode, undefined);
    assert.deepEqual(form.params.requestedSchema, { type: "object", properties: {} });
    c.send({ id: form.id, result: { action: "cancel" } });
    assert.equal((await call.result).state, "cancelled");
  } finally { c.close(); }
});
