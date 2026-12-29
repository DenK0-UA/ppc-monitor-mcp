"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const { Catalog, Transport, Changes, readOnly } = require("../plugin/server/api");

const fixture = {
  name: "analyticsadmin", version: "v1alpha", rootUrl: "https://analyticsadmin.googleapis.com/", servicePath: "",
  parameters: { fields: { location: "query", type: "string" }, alt: { location: "query", type: "string" }, access_token: { location: "query", type: "string" } },
  schemas: { Property: { type: "object", properties: { displayName: { type: "string" } } } },
  resources: { properties: { methods: {
    get: { id: "analyticsadmin.properties.get", httpMethod: "GET", path: "v1alpha/{+name}", parameters: { name: { type: "string", location: "path", required: true, pattern: "properties/[^/]+" } }, response: { $ref: "Property" } },
    patch: { id: "analyticsadmin.properties.patch", httpMethod: "PATCH", path: "v1alpha/{+name}",
      parameters: { name: { type: "string", location: "path", required: true, pattern: "properties/[^/]+" }, updateMask: { type: "string", location: "query" } }, request: { $ref: "Property" }, scopes: ["https://www.googleapis.com/auth/analytics.edit"] },
    remove: { id: "analyticsadmin.properties.delete", httpMethod: "DELETE", path: "v1alpha/{+name}", parameters: { name: { type: "string", location: "path", required: true, pattern: "properties/[^/]+" } } },
    dangerous: { id: "analyticsadmin.properties.getAndDelete", httpMethod: "POST", path: "v1alpha/{+name}:getAndDelete", parameters: { name: { location: "path", required: true } } },
  } } },
};
const spec = { api: "analyticsadmin", version: "v1alpha", method: "analyticsadmin.properties.patch", parameters: { name: "properties/123", updateMask: "displayName" }, body: { displayName: "New name" } };
function catalog(doc = fixture) { return new Catalog("analytics", async () => ({ ok: true, json: async () => structuredClone(doc) })); }
function harness(confirm = async () => true, response) {
  let now = 1000;
  const sent = [], audits = [], context = { account: "fixture-only" };
  const transport = { context: () => structuredClone(context), send: async request => {
    sent.push(structuredClone(request));
    if (response instanceof Error) throw response;
    return response || { ok: true, http_status: 200, data: { name: "properties/123" } };
  } };
  const changes = new Changes({ catalog: catalog(), transport, confirm, audit: e => audits.push(e), clock: () => now });
  return { changes, sent, audits, context, advance: () => { now += 11 * 60000; } };
}
const prepare = h => h.changes.prepare({ summary: "Rename GA4 property 123", requests: [structuredClone(spec)] });

test("catalog validates exact host, renders mask and resource without duplication", async () => {
  const c = catalog(), r = await c.request(spec);
  assert.equal(r.url, "https://analyticsadmin.googleapis.com/v1alpha/properties/123?updateMask=displayName");
  assert.equal(r.read_only, false);
  assert.equal((await c.describe(spec)).schemas.Property.type, "object");
  assert.equal((await c.list({ api: spec.api, version: spec.version, limit: 1 })).next_offset, 1);
});
test("all create/update/delete/custom methods require consent unless explicitly read-only", async () => {
  assert.equal(readOnly("analyticsadmin", { httpMethod: "POST", id: "analyticsadmin.properties.getAndDelete" }), false);
  assert.equal(readOnly("googleads", { httpMethod: "POST", id: "googleads.customers.googleAds.search" }), true);
  assert.equal(readOnly("googleads", { httpMethod: "POST", id: "googleads.customers.googleAds.mutate" }), false);
  assert.equal(readOnly("merchantapi", { httpMethod: "POST", id: "merchantapi.accounts.reports.search" }), true);
  assert.equal(readOnly("merchantapi", { httpMethod: "DELETE", id: "merchantapi.accounts.delete" }), false);
});
test("rejects cross-service, arbitrary versions, OAuth injection, unknown fields", async () => {
  const c = catalog();
  for (const bad of [
    { ...spec, api: "googleads" }, { ...spec, api: "__proto__" }, { ...spec, version: "v1alpha&host=evil" },
    { ...spec, parameters: { ...spec.parameters, access_token: "fake" } },
    { ...spec, parameters: { ...spec.parameters, alt: "media" } }, { ...spec, confirmed: true },
    { ...spec, method: "analyticsadmin.properties.fake" },
  ]) await assert.rejects(c.request(bad));
});
test("rejects resource traversal and destination changes in Discovery", async () => {
  for (const name of ["properties/..", "properties/123?key=x", "properties/123#x", "properties/\\evil"]) {
    await assert.rejects(catalog().request({ ...spec, parameters: { name } }));
  }
  await assert.rejects(catalog({ ...fixture, rootUrl: "https://evil.example/" }).request(spec));
});
test("prepare cannot mutate; immutable snapshot does not follow caller edits", async () => {
  const h = harness(), request = structuredClone(spec);
  const p = await h.changes.prepare({ summary: "Rename", requests: [request] });
  request.body.displayName = "Injected"; p.snapshot.requests[0].body.displayName = "Injected return";
  assert.equal(h.sent.length, 0);
  assert.equal(h.changes.status(p.id).snapshot.requests[0].body.displayName, "New name");
});
test("only true from trusted confirmation executes; declined and missing consent do not", async () => {
  for (const decision of [false, undefined, "true", { approved: true }]) {
    const h = harness(async () => decision), p = await prepare(h);
    assert.equal((await h.changes.apply(p.id)).state, decision === false ? "declined" : "confirmation_error"); assert.equal(h.sent.length, 0);
  }
});
test("trusted approval applies exact plan once, and does not authorize another plan", async () => {
  let approvals = 0;
  const h = harness(async review => { approvals++; assert.equal(review.requests[0].body.displayName, "New name"); return true; });
  const p = await prepare(h);
  assert.equal((await h.changes.apply(p.id)).state, "completed"); assert.equal(h.sent.length, 1);
  await assert.rejects(h.changes.apply(p.id));
  const second = await prepare(h); await h.changes.apply(second.id); assert.equal(approvals, 2);
});
test("unsupported UI and confirmation failures fail closed", async () => {
  const h = harness(async () => { throw new Error("No trusted confirmation UI"); }), p = await prepare(h);
  assert.equal((await h.changes.apply(p.id)).state, "confirmation_error"); assert.equal(h.sent.length, 0);
});
test("parallel apply calls cannot share one approval", async () => {
  let approve;
  const h = harness(() => new Promise(resolve => { approve = resolve; })), p = await prepare(h);
  const first = h.changes.apply(p.id);
  await assert.rejects(h.changes.apply(p.id)); approve(true);
  assert.equal((await first).state, "completed"); assert.equal(h.sent.length, 1);
});
test("cancel, expiry before and during confirmation block writes", async () => {
  const h = harness(), p = await prepare(h); h.changes.cancel(p.id); await assert.rejects(h.changes.apply(p.id));
  const p2 = await prepare(h); h.advance(); await assert.rejects(h.changes.apply(p2.id));
  const h2 = harness(async () => { h2.advance(); return true; }), p3 = await prepare(h2);
  assert.equal((await h2.changes.apply(p3.id)).state, "blocked"); assert.equal(h2.sent.length, 0);
});
test("changed credential/account context invalidates approval", async () => {
  const h = harness(), p = await prepare(h); h.context.account = "other"; await assert.rejects(h.changes.apply(p.id));
  const h2 = harness(async () => { h2.context.account = "other"; return true; }), p2 = await prepare(h2);
  assert.equal((await h2.changes.apply(p2.id)).state, "blocked"); assert.equal(h2.sent.length, 0);
});
test("audit failure before sending blocks all writes", async () => {
  const h = harness(), p = await prepare(h);
  h.changes.audit = () => { throw new Error("Disk full"); };
  assert.equal((await h.changes.apply(p.id)).state, "blocked"); assert.equal(h.sent.length, 0);
});
test("timeout produces unknown outcome and cannot be replayed", async () => {
  const h = harness(async () => true, new Error("Network timeout")), p = await prepare(h);
  assert.equal((await h.changes.apply(p.id)).state, "outcome_unknown");
  await assert.rejects(h.changes.apply(p.id)); assert.equal(h.sent.length, 1);
});
test("batch stops after API failure, including HTTP-200 partial failures", async () => {
  for (const response of [
    { ok: false, http_status: 403, data: {} },
    { ok: true, http_status: 200, data: { partialFailureError: { code: 3, message: "bad operation" } } },
    { ok: true, http_status: 200, data: { results: [{ error: { code: 3 } }] } },
  ]) {
    const h = harness(async () => true, response);
    const p = await h.changes.prepare({ summary: "Two operations", requests: [spec, spec] });
    assert.equal((await h.changes.apply(p.id)).state, "stopped_on_api_error"); assert.equal(h.sent.length, 1);
  }
});
test("large requests cannot be silently truncated for approval", async () => {
  const h = harness();
  await assert.rejects(h.changes.prepare({ summary: "Big", requests: [{ ...spec, body: { displayName: "x".repeat(50000) } }] }));
  assert.equal(h.sent.length, 0);
});
test("transport rejects external destinations before reading any credentials", async () => {
  const t = new Transport({});
  await assert.rejects(t.send({ api: "googleads", url: "https://evil.example/" }));
});
test("transport sends one request, refuses redirects, and does not retry errors", async () => {
  const calls = [];
  const t = new Transport({ GOOGLE_ADS_DEVELOPER_TOKEN: "a".repeat(22), GOOGLE_ADS_LOGIN_CUSTOMER_ID: "1234567890" }, async (url, options) => {
    calls.push({ url, options }); return { ok: false, status: 401, headers: new Headers(), text: async () => '{"error":{"message":"Denied"}}' };
  });
  t.accessToken = async () => "fake-test-token";
  const result = await t.send({ api: "googleads", url: "https://googleads.googleapis.com/v99/customers/123:mutate", http_method: "POST", body: { mutateOperations: [] } });
  assert.equal(result.http_status, 401); assert.equal(calls.length, 1);
  assert.equal(calls[0].options.redirect, "error"); assert.equal(calls[0].options.headers["login-customer-id"], "1234567890");
});
