"use strict";

const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { normalizeConfirmation, confirmationState } = require("./confirmation-result");

const APIS = Object.freeze({
  googleads: { service: "ads", host: "googleads.googleapis.com" },
  analyticsadmin: { service: "analytics", host: "analyticsadmin.googleapis.com" },
  analyticsdata: { service: "analytics", host: "analyticsdata.googleapis.com" },
  merchantapi: { service: "merchant", host: "merchantapi.googleapis.com" },
});
const clone = value => JSON.parse(JSON.stringify(value));
const digest = value => crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
const object = value => value !== null && typeof value === "object" && !Array.isArray(value);
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
function assert(condition, message) { if (!condition) throw new Error(message); }
function flatten(resources, result = new Map()) {
  for (const resource of Object.values(resources || {})) {
    for (const method of Object.values(resource.methods || {})) result.set(method.id, method);
    flatten(resource.resources, result);
  }
  return result;
}
function readOnly(api, method) {
  if (["GET", "HEAD"].includes(method.httpMethod)) return true;
  // No inference from a caller-provided flag or from words like "get" in a name.
  const safe = {
    googleads: new Set(["googleads.customers.googleAds.search", "googleads.customers.googleAds.searchStream", "googleads.googleAdsFields.search"]),
    analyticsadmin: new Set(["analyticsadmin.accounts.runAccessReport", "analyticsadmin.properties.runAccessReport", "analyticsadmin.accounts.searchChangeHistoryEvents"]),
    analyticsdata: new Set(["analyticsdata.properties.runReport", "analyticsdata.properties.runRealtimeReport", "analyticsdata.properties.batchRunReports", "analyticsdata.properties.batchRunRealtimeReports", "analyticsdata.properties.runPivotReport", "analyticsdata.properties.batchRunPivotReports", "analyticsdata.properties.runFunnelReport", "analyticsdata.properties.checkCompatibility"]),
    merchantapi: new Set(["merchantapi.accounts.reports.search"]),
  };
  return method.httpMethod === "POST" && safe[api]?.has(method.id) === true;
}

class Catalog {
  constructor(service, fetcher = fetch) { this.service = service; this.fetch = fetcher; this.cache = new Map(); }
  check(api, version) {
    assert(own(APIS, api) && APIS[api].service === this.service, "API does not belong to this connector");
    assert(typeof version === "string" && /^[a-z0-9_]+$/.test(version), "Specify an exact public API version from the catalog");
  }
  async versions() {
    const response = await this.fetch("https://www.googleapis.com/discovery/v1/apis", { redirect: "error", signal: AbortSignal.timeout(30000) });
    assert(response.ok, `Discovery directory failed (${response.status})`);
    const data = await response.json();
    return {
      versions: (data.items || []).filter(item => own(APIS, item.name) && APIS[item.name].service === this.service)
        .map(item => ({ api: item.name, version: item.version, preferred: item.preferred, title: item.title })),
      note: "An API may omit versions from this directory. An exact version documented by Google can also be supplied; it is verified against that API's public Discovery document. No arbitrary URLs are accepted.",
    };
  }
  async get(api, version) {
    this.check(api, version);
    const key = `${api}:${version}`;
    if (this.cache.get(key)?.expires > Date.now()) return this.cache.get(key);
    const response = await this.fetch(`https://${APIS[api].host}/$discovery/rest?version=${encodeURIComponent(version)}`, { redirect: "error", signal: AbortSignal.timeout(30000) });
    assert(response.ok, `Discovery ${api}/${version} failed (${response.status})`);
    const doc = await response.json();
    assert(doc.name === api && doc.version === version, "Discovery document identity mismatch");
    const root = new URL(doc.rootUrl);
    assert(root.origin === `https://${APIS[api].host}` && root.pathname === "/" && !root.search && !root.hash, "Unexpected API root");
    assert(typeof doc.servicePath === "string" && !/[?#\\]/.test(doc.servicePath) && !doc.servicePath.split("/").includes(".."), "Invalid service path");
    const methods = flatten(doc.resources);
    for (const method of Object.values(doc.methods || {})) methods.set(method.id, method);
    const value = { doc, methods, expires:Date.now()+86400000 };
    this.cache.set(key, value);
    return value;
  }
  async list({ api, version, filter = "", offset = 0, limit = 100 }) {
    assert(Number.isInteger(offset) && offset >= 0 && Number.isInteger(limit) && limit > 0 && limit <= 200, "Invalid pagination (limit 1–200)");
    const { methods } = await this.get(api, version);
    const rows = [...methods.values()].filter(m => `${m.id} ${m.description || ""}`.toLowerCase().includes(String(filter).toLowerCase()));
    return { total: rows.length, next_offset: offset + limit < rows.length ? offset + limit : null,
      methods: rows.slice(offset, offset + limit).map(m => ({ method: m.id, http_method: m.httpMethod, path: m.path, requires_confirmation: !readOnly(api, m) })) };
  }
  async describe({ api, version, method }) {
    const { doc, methods } = await this.get(api, version);
    const m = methods.get(method);
    assert(m, "Unknown method; use list_methods first");
    const schemas = {};
    function visit(value) {
      if (!object(value) && !Array.isArray(value)) return;
      if (value.$ref && !own(schemas, value.$ref) && own(doc.schemas || {}, value.$ref)) {
        schemas[value.$ref] = doc.schemas[value.$ref]; visit(schemas[value.$ref]);
      }
      for (const v of Object.values(value)) visit(v);
    }
    visit(m.request); visit(m.response);
    return { api, version, method: m, common_parameters: doc.parameters, schemas, requires_confirmation: !readOnly(api, m) };
  }
  async request(spec) {
    assert(object(spec), "Request must be an object");
    const { api, version, method, parameters = {}, body } = spec;
    assert(Object.keys(spec).every(k => ["api", "version", "method", "parameters", "body"].includes(k)), "Unknown request field");
    assert(object(parameters), "parameters must be an object");
    const { doc, methods } = await this.get(api, version);
    const m = methods.get(method);
    assert(m && ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"].includes(m.httpMethod), "Unknown or unsupported method");
    const defs = { ...doc.parameters, ...m.parameters };
    for (const [key, value] of Object.entries(parameters)) {
      assert(own(defs, key) && !["access_token", "oauth_token", "key", "callback", "uploadType", "upload_protocol", "$.xgafv"].includes(key), `Unsupported parameter: ${key}`);
      const d = defs[key];
      const values = d.repeated ? value : [value];
      assert(Array.isArray(values), `${key} must be an array`);
      for (const v of values) {
        assert(["string", "number", "boolean"].includes(typeof v), `${key} must be scalar`);
        if (d.type === "boolean") assert(typeof v === "boolean", `${key} must be boolean`);
        if (d.type === "integer") assert(/^-?\d+$/.test(String(v)), `${key} must be integer`);
        if (d.enum) assert(d.enum.includes(v), `Invalid enum for ${key}`);
        if (d.pattern) assert(new RegExp(`^(?:${d.pattern})$`).test(String(v)), `Invalid pattern for ${key}`);
      }
    }
    for (const [key, d] of Object.entries(defs)) if (d.required) assert(own(parameters, key), `Missing parameter: ${key}`);
    const resource = m.path.replace(/\{(\+)?([^}]+)\}/g, (_, reserved, key) => {
      assert(own(parameters, key), `Missing path parameter: ${key}`);
      const value = String(parameters[key]);
      assert(value && !/[\\?#\x00-\x1f]/.test(value) && !value.split("/").some(p => p === "." || p === ".."), "Unsafe resource path");
      return reserved ? value.split("/").map(encodeURIComponent).join("/") : encodeURIComponent(value);
    });
    const url = new URL(doc.servicePath + resource, doc.rootUrl);
    assert(url.origin === `https://${APIS[api].host}`, "Unexpected API destination");
    for (const [key, value] of Object.entries(parameters)) if (defs[key].location === "query") {
      assert(key !== "alt" || value === "json", "Only JSON responses supported");
      for (const v of (Array.isArray(value) ? value : [value])) url.searchParams.append(key, String(v));
    }
    assert(body === undefined || (m.request && object(body) && !["GET", "HEAD"].includes(m.httpMethod)), "This method does not accept a JSON object body");
    return { api, version, method, http_method: m.httpMethod, url: url.href,
      ...(body === undefined ? {} : { body: clone(body) }), read_only: readOnly(api, m), scopes: m.scopes || [] };
  }
}

class Transport {
  constructor(env = process.env, fetcher = fetch) { this.env = env; this.fetch = fetcher; this.token = null; }
  credentialFile() { return this.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(os.homedir(), ".config/gcloud/application_default_credentials.json"); }
  async accessToken() {
    const raw = fs.readFileSync(this.credentialFile(), "utf8");
    const fingerprint = digest(raw);
    if (this.token && this.token.fingerprint === fingerprint && this.token.exp > Date.now() + 60000) return this.token.value;
    if(this.refresh?.fingerprint===fingerprint)return this.refresh.promise;
    const promise=this.mint(raw,fingerprint);
    this.refresh={fingerprint,promise};
    try{return await promise}finally{if(this.refresh?.promise===promise)this.refresh=null}
  }
  async mint(raw,fingerprint){
    const adc = JSON.parse(raw.replace(/^\uFEFF/, ""));
    assert(adc.type === "authorized_user" && adc.refresh_token && adc.client_id && adc.client_secret, "This connector requires authorized_user ADC; repeat the local OAuth login");
    const response = await this.fetch("https://oauth2.googleapis.com/token", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(30000),
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "refresh_token", client_id: adc.client_id, client_secret: adc.client_secret, refresh_token: adc.refresh_token }),
    });
    const data = await response.json();
    assert(response.ok && typeof data.access_token === "string", `OAuth refresh failed (${response.status}); repeat local login`);
    this.token = { value: data.access_token, fingerprint, exp: Date.now() + Number(data.expires_in || 3600) * 1000 };
    return this.token.value;
  }
  context() {
    return { access_mode: this.env.GOOGLE_ADS_ACCESS_MODE || "mcc", login_customer_id: this.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID || null,
      linked_customer_id: this.env.GOOGLE_ADS_LINKED_CUSTOMER_ID || null,
      credential_file: this.credentialFile(), credential_fingerprint: digest(fs.readFileSync(this.credentialFile(), "utf8")),
      ads_token_fingerprint: this.env.GOOGLE_ADS_DEVELOPER_TOKEN ? digest(this.env.GOOGLE_ADS_DEVELOPER_TOKEN) : null };
  }
  async send(request, expectedContext) {
    assert(own(APIS, request.api) && new URL(request.url).origin === `https://${APIS[request.api].host}`, "Disallowed API destination");
    if (expectedContext) assert(JSON.stringify(this.context()) === JSON.stringify(expectedContext), "Authentication context changed before send");
    const headers = { Authorization: `Bearer ${await this.accessToken()}`, Accept: "application/json" };
    if (expectedContext) assert(JSON.stringify(this.context()) === JSON.stringify(expectedContext), "Authentication context changed during token refresh");
    if (request.body !== undefined) headers["Content-Type"] = "application/json";
    if (request.api === "googleads") {
      assert(/^[A-Za-z0-9_-]{20,30}$/.test(this.env.GOOGLE_ADS_DEVELOPER_TOKEN || ""), "Google Ads developer token is unavailable");
      headers["developer-token"] = this.env.GOOGLE_ADS_DEVELOPER_TOKEN;
      if (this.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID) {
        assert(/^\d{10}$/.test(this.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID), "Invalid login customer ID");
        headers["login-customer-id"] = this.env.GOOGLE_ADS_LOGIN_CUSTOMER_ID;
      }
      if (this.env.GOOGLE_ADS_LINKED_CUSTOMER_ID) {
        assert(/^\d{10}$/.test(this.env.GOOGLE_ADS_LINKED_CUSTOMER_ID), "Invalid linked customer ID");
        headers["linked-customer-id"] = this.env.GOOGLE_ADS_LINKED_CUSTOMER_ID;
      }
    }
    // Never retry writes, including auth failures or network timeouts.
    const response = await this.fetch(request.url, { method: request.http_method, headers,
      ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }), redirect: "error", signal: AbortSignal.timeout(90000) });
    const text = await response.text();
    let data; try { data = text ? JSON.parse(text) : {}; } catch { data = { non_json_response: text.slice(0, 2000) }; }
    return { ok: response.ok, http_status: response.status, request_id: response.headers.get("request-id"), data };
  }
}

class Changes {
  constructor({ catalog, transport, confirm, audit = () => {}, clock = Date.now }) {
    Object.assign(this, { catalog, transport, confirm, audit, clock }); this.plans = new Map();
  }
  async prepare({ requests, summary }) {
    assert(typeof summary === "string" && summary.trim() && summary.length <= 2000, "Provide a concise change summary");
    assert(Array.isArray(requests) && requests.length > 0 && requests.length <= 100, "Use 1–100 requests per approval (API batch operations may be used)");
    for (const [id, p] of this.plans) if (p.expires_at <= this.clock() && p.state !== "executing") this.plans.delete(id);
    assert(this.plans.size < 100, "Too many pending plans; cancel unused plans");
    const resolved = [];
    for (const spec of requests) resolved.push(await this.catalog.request(spec));
    assert(resolved.some(r => !r.read_only), "Use api_read for a read-only request");
    const snapshot = { summary, context: this.transport.context(), requests: resolved };
    const encoded = JSON.stringify(snapshot, null, 2);
    // Never truncate the review. Divide oversized batches into separate approvals.
    assert(Buffer.byteLength(encoded) <= 48000, "Approval payload exceeds 48 KB; split into smaller plans");
    const plan = { id: crypto.randomUUID(), sha256: digest(snapshot), snapshot: clone(snapshot), state: "prepared", expires_at: this.clock() + 10 * 60000 };
    this.plans.set(plan.id, plan);
    this.audit({ event: "prepared", id: plan.id, sha256: plan.sha256, methods: resolved.map(r => r.method) });
    return { ...clone(plan), notice: "No remote changes made. Explain all changes in chat, including account/resource, old/new values and consequences, then call apply_change to request the single trusted user confirmation. Do not require a separate permission message. A plan is single-use, expires in 10 minutes and is lost on restart. Multiple HTTP requests are NOT atomic; execution stops at the first failure." };
  }
  status(id) { const p = this.plans.get(id); assert(p, "Unknown plan or server restarted"); return clone(p); }
  cancel(id) { const p = this.plans.get(id); assert(p && p.state === "prepared", "Only a prepared plan can be cancelled"); p.state = "cancelled"; return { id, state: p.state }; }
  async apply(id, confirmationContext = {}) {
    const p = this.plans.get(id);
    assert(p && p.state === "prepared", "Plan unavailable, already used, cancelled, or awaiting approval");
    assert(p.expires_at > this.clock(), "Plan expired; prepare a new one");
    assert(digest(p.snapshot) === p.sha256, "Plan integrity failure");
    assert(JSON.stringify(this.transport.context()) === JSON.stringify(p.snapshot.context), "Authentication context changed; prepare again");
    p.state = "awaiting_confirmation"; // Acquire before await: parallel calls cannot reuse a plan.
    let awaitingConfirmation = true;
    try {
      const decision = normalizeConfirmation(await this.confirm({ id: p.id, sha256: p.sha256, ...clone(p.snapshot) }, confirmationContext));
      awaitingConfirmation = false;
      p.confirmation = clone(decision);
      if (decision.action !== "accept") {
        p.state = confirmationState(decision);
        this.audit({ event: p.state, id, confirmation: p.confirmation });
        return { id, state: p.state, confirmation: p.confirmation, remote_changes: false };
      }
      assert(p.expires_at > this.clock(), "Plan expired while awaiting approval");
      assert(digest(p.snapshot) === p.sha256, "Plan changed while awaiting approval");
      assert(JSON.stringify(this.transport.context()) === JSON.stringify(p.snapshot.context), "Authentication context changed during approval");
      this.audit({ event: "approved", id, sha256: p.sha256 });
      p.state = "executing"; p.results = [];
      for (const request of p.snapshot.requests) {
        assert(JSON.stringify(this.transport.context()) === JSON.stringify(p.snapshot.context), "Authentication context changed during batch");
        this.audit({ event: "sending", id, index: p.results.length, method: request.method });
        const result = await this.transport.send(request, p.snapshot.context);
        p.results.push(result);
        this.audit({ event: "response", id, index: p.results.length - 1, status: result.http_status, request_id: result.request_id });
        // Batch APIs may return HTTP 200 with individual failures. Do not proceed blindly.
        const hasError = value => object(value) || Array.isArray(value)
          ? Object.entries(value).some(([k, v]) => ((k === "error" || k === "errors") && v && (!Array.isArray(v) || v.length)) || (k === "partialFailureError" && v?.code) || hasError(v)) : false;
        if (!result.ok || hasError(result.data)) { p.state = "stopped_on_api_error"; break; }
      }
      if (p.state === "executing") p.state = "completed";
      return { id, state: p.state, results: clone(p.results), note: "Check per-operation results and read back the affected resources. No automatic retries or rollback." };
    } catch (error) {
      p.state = p.state === "executing" ? "outcome_unknown" : awaitingConfirmation ? "confirmation_error" : "blocked";
      p.error = error.message;
      // Once sent, a timeout does not prove that nothing changed. Never reuse this approval.
      return { id, state: p.state, error: p.error, ...(p.state === "outcome_unknown" ? {} : { remote_changes: false }), results: clone(p.results || []), note: p.state === "outcome_unknown" ? "Read back affected resources before preparing a fresh plan. The last request may have committed." : "No requests executed by this apply call." };
    }
  }
}

function auditLogger(service) {
  const dir = path.join(os.homedir(), ".google-marketing-audit");
  return event => {
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    fs.appendFileSync(path.join(dir, `${service}.jsonl`), JSON.stringify({ time: new Date().toISOString(), ...event }) + "\n", { mode: 0o600 });
  };
}
module.exports = { APIS, Catalog, Transport, Changes, readOnly, auditLogger, digest };
