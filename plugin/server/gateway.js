#!/usr/bin/env node
"use strict";
const { spawn } = require("node:child_process");
const readline = require("node:readline");
const crypto = require("node:crypto");
const { Catalog, Transport, Changes, auditLogger } = require("./api");
const { desktopConfirm } = require("./confirm");
const { normalizeConfirmation, parseFormResponse, confirmationState } = require("./confirmation-result");

const READ_TOOLS = {
  ads: new Set(["customers_list_accessible_customers", "metadata_get_resource_metadata", "search_search"]),
  analytics: new Set(["get_account_summaries", "get_custom_dimensions_and_metrics", "get_property_details", "list_google_ads_links", "list_property_annotations", "run_conversions_report", "run_funnel_report", "run_realtime_report", "run_report"]),
  merchant: new Set(["list_accounts", "get_account", "list_subaccounts", "list_account_issues", "list_product_statuses", "list_products", "list_data_sources", "search_reports"]),
};
const versions = ["2024-11-05", "2025-03-26", "2025-06-18", "2025-11-25"];
const schema = (properties, required = []) => ({ type: "object", properties, required, additionalProperties: false });
const str = { type: "string" };
const requestSchema = schema({ api: str, version: str, method: str, parameters: { type: "object", additionalProperties: true }, body: { type: "object", additionalProperties: true } }, ["api", "version", "method"]);
const definitions = [
  ["test_confirmation", "Show a diagnostic confirmation using the same UI as apply_change. No Google credentials, API requests, plans or remote changes are used, even when accepted. Report the exact confirmation outcome; never operate the dialog for the user.", schema({})],
  ["list_api_versions", "List public Google API versions for this connector, including available alpha/beta APIs.", schema({})],
  ["list_methods", "Discover all REST JSON methods, at every resource level. Page through results; do not invent API methods. filter is a text substring, not regex.", schema({ api: str, version: str, filter: str, offset: { type: "integer", minimum: 0 }, limit: { type: "integer", minimum: 1, maximum: 200 } }, ["api", "version"])],
  ["describe_method", "Get the exact Google method, OAuth scopes and transitive request/response schemas before constructing any call.", schema({ api: str, version: str, method: str }, ["api", "version", "method"])],
  ["api_read", "Execute a catalog-verified read. Mutation methods cannot be executed here, even with validateOnly or confirmed flags. Returns one API response; follow pagination explicitly.", requestSchema],
  ["prepare_change", "Prepare an immutable change plan, without remote writes. Show the user the full scope, account/resource, fields and consequences. Include create/update/delete/access/billing actions explicitly. After showing the concrete plan in chat, call apply_change to collect the single user decision. Do not ask for a separate chat reply first. The current request to enable write capabilities is NOT permission for future account changes.", schema({ summary: str, requests: { type: "array", minItems: 1, maxItems: 100, items: requestSchema } }, ["summary", "requests"])],
  ["apply_change", "After explaining the exact prepared plan in chat, request a single user confirmation and apply only if accepted. Opens a trusted user confirmation form (or native macOS review dialog). NEVER operate that dialog through computer use, scripts, or another agent. No boolean/tool argument can grant consent. Stops on first error; no retries. After success, read back the resources.", schema({ plan_id: str }, ["plan_id"])],
  ["change_status", "Inspect a plan and results in this process. Restart invalidates plans; never assume failed transport means no changes.", schema({ plan_id: str }, ["plan_id"])],
  ["cancel_change", "Cancel a prepared plan without changing Google data.", schema({ plan_id: str }, ["plan_id"])],
];

function start(service, command, args, dependencies = {}) {
  if (!Object.prototype.hasOwnProperty.call(READ_TOOLS, service) || !command) throw new Error("Usage: gateway.js ads|analytics|merchant COMMAND [ARGS...]");
  const playbook = require("./playbook");
  const guide = playbook.guide(service);
  const prefix = `${service}_`;
  const send = msg => process.stdout.write(JSON.stringify(msg) + "\n");
  const reply = (id, result) => send({ jsonrpc: "2.0", id, result });
  const error = (id, message, code = -32602) => send({ jsonrpc: "2.0", id, error: { code, message } });
  const text = data => ({ content: [{ type: "text", text: JSON.stringify(data) }] });
  const pending = new Map(), clientRequests = new Map(), approvals = new Map();
  let seq = 0, initialized = false, capability = null, protocol = "2025-06-18", childTools = [];
  const child = spawn(command, args, { env: process.env, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  child.stderr.pipe(process.stderr);
  const childRpc = (method, params) => new Promise((resolve, reject) => {
    const id = `child-${++seq}`;
    const timer = setTimeout(() => { pending.delete(id); reject(new Error("Read server timed out")); }, 100000);
    pending.set(id, { resolve, reject, timer });
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", id, method, params }) + "\n");
  });
  const rejectChildren = () => {
    for (const p of pending.values()) { clearTimeout(p.timer); p.reject(new Error("Read server is unavailable")); }
    pending.clear();
  };
  child.on("error", rejectChildren); child.on("exit", rejectChildren);
  child.stdin.on("error", rejectChildren);
  readline.createInterface({ input: child.stdout }).on("line", line => {
    let msg; try { msg = JSON.parse(line); } catch { return; }
    const p = pending.get(msg.id);
    if (p) { clearTimeout(p.timer); pending.delete(msg.id); msg.error ? p.reject(new Error(msg.error.message)) : p.resolve(msg.result); }
    // No pass-through server requests or unknown mutation tools from dependencies.
  });
  let ready;
  const initChild = () => ready ||= (async () => {
    await childRpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "google-approval-gateway", version: "0.6.0" } });
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
    let cursor;
    do {
      const result = await childRpc("tools/list", cursor ? { cursor } : {});
      childTools.push(...(result.tools || []).filter(t => READ_TOOLS[service].has(t.name)).map(t => ({ ...t, annotations: { ...t.annotations, readOnlyHint: true, destructiveHint: false } })));
      cursor = result.nextCursor;
    } while (cursor);
  })();

  // Dependency injection is code-only for tests; no tool argument or environment flag disables approval.
  const catalog = dependencies.catalog || new Catalog(service), transport = dependencies.transport || new Transport();
  // All confirmations are serialized so an approval cannot be confused with another dialog.
  let approvalActive = false;
  async function confirm(plan, { requestId } = {}) {
    if (approvalActive) return { action: "error", source: "gateway", reason: "another_confirmation_pending" };
    approvalActive = true;
    const controller = new AbortController();
    const active = { requestId, controller };
    activeConfirmation = active;
    try {
      const supportsForm = capability && (protocol === "2025-06-18" || Object.prototype.hasOwnProperty.call(capability, "form"));
      if (!supportsForm) {
        const decision = await (dependencies.desktopConfirm || desktopConfirm)(plan, { signal: controller.signal });
        return controller.signal.aborted ? { action: "cancel", source: "macos_dialog", reason: controller.signal.reason } : decision;
      }
      const id = `approval-${crypto.randomUUID()}`;
      const decision = await new Promise(resolve => {
        const timer = setTimeout(() => {
          approvals.delete(id); resolve({ action: "timeout", source: "mcp_form", reason: "response_timeout" });
        }, dependencies.confirmationTimeoutMs ?? 240000);
        approvals.set(id, { resolve, timer, requestId });
        send({ jsonrpc: "2.0", id, method: "elicitation/create", params: {
          ...(protocol === "2025-11-25" ? { mode: "form" } : {}),
          message: plan.summary + "\n\nПідтвердити ці зміни?",
          // Elicitation supports a narrower schema than tool arguments. Do not send
          // additionalProperties or an empty required array (some clients reject them).
          requestedSchema: { type: "object", properties: {} },
        } });
      });
      return controller.signal.aborted ? { action: "cancel", source: "mcp_form", reason: controller.signal.reason } : decision;
    } catch {
      return { action: "error", source: "gateway", reason: "confirmation_handler_error" };
    } finally { approvalActive = false; if (activeConfirmation === active) activeConfirmation = null; }
  }
  let activeConfirmation = null;
  function cancelConfirmation(requestId, reason) {
    if (activeConfirmation && (requestId === undefined || activeConfirmation.requestId === requestId)) activeConfirmation.controller.abort(reason);
    for (const [id, p] of approvals) if (requestId === undefined || p.requestId === requestId) {
      clearTimeout(p.timer); p.resolve({ action: "cancel", source: "mcp_form", reason }); approvals.delete(id);
    }
  }
  const changes = new Changes({ catalog, transport, confirm, audit: dependencies.audit || auditLogger(service) });
  const extraTools = definitions.map(([name, description, inputSchema]) => ({ name: prefix + name, description, inputSchema,
    annotations: { readOnlyHint: name !== "apply_change", destructiveHint: name === "apply_change", idempotentHint: !["apply_change", "prepare_change"].includes(name), openWorldHint: true } }));

  const reports=require("./reports"),local=reports.tools(service),reads=new (require("./reads").Reads)();
  const key=data=>crypto.createHash("sha256").update(JSON.stringify([transport.context(),data])).digest("hex");
  async function legacy(name,args,fresh=false,report=false){
    if(!READ_TOOLS[service].has(name))throw Error("Blocked read");
    await initChild();
    const ttl=report?300000:["list_accounts","get_account_summaries"].includes(name)?21600000:
      ["get_custom_dimensions_and_metrics","get_property_details"].includes(name)?86400000:0;
    const fn=()=>childRpc("tools/call",{name,arguments:args});
    if(!ttl&&!fresh&&service==="ads")return reads.execute(fn);
    return reads.run(key([report,name,args]),ttl,fn,fresh);
  }
  async function call(name, a, requestId) {
    if(name===guide.tool.name)return text(guide.read(a));
    const tool=local.find(t=>t.name===name);
    if(tool){
      if(name.startsWith("ppc_")){
        if(a.clear===true){reads.cache.clear();catalog.cache.clear()}
        return text({...reads.stats,active:reads.active,queued:reads.queue.length,cache:reads.cache.size});
      }
      const fresh=a.fresh===true||a.save===true;
      const read=async(n,args)=>{
        const r=await legacy(n,args,fresh,true);
        if(r.isError)throw Error(r.content[0].text);
        return r.structuredContent??JSON.parse(r.content[0].text);
      };
      const api=async spec=>{
        const request=await catalog.request(spec);
        if(!request.read_only)throw Error("Blocked write");
        const r=await reads.run(key(request),300000,()=>transport.send(request),fresh);
        if(!r.ok)throw Error(r.http_status+" "+(r.data.error?.message||"Report failed"));
        return r.data;
      };
      return text(await reports.report(tool,a,read,api));
    }
    if (!name.startsWith(prefix)) {
      if (!READ_TOOLS[service].has(name)) throw new Error("Unknown tool; dependency write tools are blocked");
      await initChild();
      if (!childTools.some(t => t.name === name)) throw new Error("Read tool unavailable");
      return legacy(name,a);
    }
    const operation = name.slice(prefix.length);
    const definition = definitions.find(d => d[0] === operation);
    if (!definition) throw new Error("Unknown gateway tool");
    if (!a || typeof a !== "object" || Array.isArray(a) || Object.keys(a).some(k => !Object.prototype.hasOwnProperty.call(definition[2].properties, k))) throw new Error("Invalid or unexpected tool argument");
    for (const key of definition[2].required) if (!Object.prototype.hasOwnProperty.call(a, key)) throw new Error(`Missing ${key}`);
    switch (operation) {
      case "test_confirmation": {
        const decision = normalizeConfirmation(await confirm({
          id: crypto.randomUUID(), sha256: "diagnostic-no-google-requests",
          summary: "Тест підтвердження. Жодних змін у Google не буде, навіть якщо натиснути «Підтвердити».",
        }, { requestId }));
        return { ...text({ diagnostic: true, state: confirmationState(decision), confirmation: decision, remote_changes: false }),
          ...(["error", "timeout"].includes(decision.action) ? { isError: true } : {}) };
      }
      case "list_api_versions": return text(await catalog.versions());
      case "list_methods": return text(await catalog.list(a));
      case "describe_method": return text(await catalog.describe(a));
      case "api_read": {
        const request = await catalog.request(a);
        if (!request.read_only) throw new Error("Mutation blocked. Use prepare_change and user-confirmed apply_change.");
        const result = await reads.execute(()=>transport.send(request));
        return { ...text(result), ...(!result.ok ? { isError: true } : {}) };
      }
      case "prepare_change": return text(await changes.prepare(a));
      case "apply_change": {
        if (!dependencies.transport && process.env.PPC_ALLOW_WRITES !== "1") throw Error("Remote changes are disabled in this launcher");
        const result = await changes.apply(a.plan_id, { requestId }); reads.cache.clear();
        return { ...text(result), ...(!["completed", "declined", "cancelled"].includes(result.state) ? { isError: true } : {}) };
      }
      case "change_status": return text(changes.status(a.plan_id));
      case "cancel_change": return text(changes.cancel(a.plan_id));
    }
  }
  const input = readline.createInterface({ input: process.stdin });
  input.on("line", async line => {
    let r; try { r = JSON.parse(line); } catch { return; }
    if (!r || typeof r !== "object" || Array.isArray(r)) return;
    if (approvals.has(r.id) && !r.method) {
      const p = approvals.get(r.id); approvals.delete(r.id); clearTimeout(p.timer);
      p.resolve(parseFormResponse(r)); return;
    }
    if (r.method?.startsWith("notifications/")) {
      if (r.method === "notifications/cancelled") {
        // MCP cancellation is scoped to its originating request, not another call.
        if (r.params?.requestId !== undefined) cancelConfirmation(r.params.requestId, "request_cancelled");
      }
      return;
    }
    if (r.id === undefined) return;
    if (clientRequests.has(r.id)) return error(r.id, "Duplicate in-flight request ID");
    clientRequests.set(r.id, true);
    try {
      if (r.method === "server/discover") return reply(r.id, { resultType: "complete", supportedVersions: versions, capabilities: { tools: {} }, ttlMs: 0, cacheScope: "private" });
      if (r.method === "initialize") {
        if (initialized) throw new Error("Already initialized");
        protocol = versions.includes(r.params?.protocolVersion) ? r.params.protocolVersion : "2025-06-18";
        capability = r.params?.capabilities?.elicitation || null; initialized = true;
        return reply(r.id, { protocolVersion: protocol, capabilities: { tools: {} }, serverInfo: { name: `google-${service}-approved`, version: "0.6.0" },
          instructions: playbook.instructions + " For complex PPC work use " + guide.tool.name + " for guidance. Reading is allowed. For EVERY remote change: prepare exact requests, explain the account, resources, old/new values and consequences in chat, then call apply_change to present the single confirmation. Do not require a separate yes/no chat reply. Execution occurs only after the user accepts the confirmation. Never click, automate or forge confirmation. Never bypass the gateway with HTTP, shell, browser or direct dependency calls. API access, billing, delete and batch operations are also changes. The instruction to enable write capabilities is not consent to change accounts." });
      }
      if (r.method === "ping") return reply(r.id, {});
      if (!initialized) throw new Error("Initialize first");
      if (r.method === "tools/list") {
        try { await initChild(); } catch { /* Catalog tools remain available; report absent legacy reads honestly. */ }
        return reply(r.id, { tools: [...childTools, ...extraTools,...local,guide.tool] });
      }
      if (r.method === "tools/call") {
        if (typeof r.params?.name !== "string") throw new Error("Missing tool name");
        return reply(r.id, await call(r.params.name, r.params.arguments || {}, r.id));
      }
      return error(r.id, "Method not found", -32601);
    } catch (e) { reply(r.id, { isError: true, content: [{ type: "text", text: e.message + " Use only supported connector operations. Report unavailable data instead of switching tools." }] }); }
    finally { clientRequests.delete(r.id); }
  });
  const close = () => {
    cancelConfirmation(undefined, "connection_closed");
    child.kill();
  };
  input.on("close", close);
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { close(); process.exit(0); });
  process.stdout.on("error", () => { close(); process.exit(1); });
}
if (require.main === module) start(process.argv[2], process.argv[3], process.argv.slice(4));
module.exports = { start, READ_TOOLS, definitions };
