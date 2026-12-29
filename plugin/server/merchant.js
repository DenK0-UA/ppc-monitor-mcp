#!/usr/bin/env node

"use strict";

const {Transport}=require("./api");
const auth=new Transport();
const readline = require("node:readline");

const API_ROOT = "https://merchantapi.googleapis.com";
const DEFAULT_PROTOCOL = "2025-06-18";

const objectSchema = (properties, required = []) => ({
  type: "object",
  additionalProperties: false,
  properties,
  required,
});

const accountId = {
  type: "string",
  description: "Merchant Center account ID (digits only).",
};
const pageSize = {
  type: "integer",
  minimum: 1,
  maximum: 500,
  default: 100,
};
const productStatusPageSize = {
  type: "integer",
  minimum: 1,
  maximum: 250,
  default: 100,
};
const pageToken = { type: "string", description: "Token returned by the previous page." };

const tools = [
  {
    name: "list_accounts",
    description: "List Merchant Center accounts accessible to the authenticated Google user.",
    inputSchema: objectSchema({ page_size: pageSize, page_token: pageToken, filter: { type: "string" } }),
  },
  {
    name: "get_account",
    description: "Get read-only details for one Merchant Center account.",
    inputSchema: objectSchema({ account_id: accountId }, ["account_id"]),
  },
  {
    name: "list_subaccounts",
    description: "List subaccounts of an advanced Merchant Center account.",
    inputSchema: objectSchema({ account_id: accountId, page_size: pageSize, page_token: pageToken }, ["account_id"]),
  },
  {
    name: "list_account_issues",
    description: "List account-level issues, severities, and affected destinations.",
    inputSchema: objectSchema({ account_id: accountId, page_size: pageSize, page_token: pageToken, language_code: { type: "string", default: "uk" } }, ["account_id"]),
  },
  {
    name: "list_product_statuses",
    description: "Summarize approved, pending, and disapproved products plus aggregate issues.",
    inputSchema: objectSchema({
      account_id: accountId,
      page_size: productStatusPageSize,
      page_token: pageToken,
      filter: { type: "string", description: "Optional Merchant API filter for aggregate product statuses." },
    }, ["account_id"]),
  },
  {
    name: "list_products",
    description: "List final processed products with status and item issues.",
    inputSchema: objectSchema({ account_id: accountId, page_size: pageSize, page_token: pageToken }, ["account_id"]),
  },
  {
    name: "list_data_sources",
    description: "List Merchant Center data source configurations and feed inputs.",
    inputSchema: objectSchema({ account_id: accountId, page_size: pageSize, page_token: pageToken }, ["account_id"]),
  },
  {
    name: "search_reports",
    description: "Run a read-only Merchant Center Query Language (MCQL) report.",
    inputSchema: objectSchema({
      account_id: accountId,
      query: { type: "string", minLength: 1, description: "MCQL SELECT query." },
      page_size: pageSize,
      page_token: pageToken,
    }, ["account_id", "query"]),
  },
];

function normalizeAccountId(value) {
  const id = String(value || "").replace(/\D/g, "");
  if (!id) throw new Error("account_id must contain digits");
  return id;
}

function addPaging(params, args, maximum = 500) {
  const size = Math.max(1, Math.min(maximum, Number(args.page_size || 100)));
  params.set("pageSize", String(size));
  if (args.page_token) params.set("pageToken", String(args.page_token));
}

async function request(path, options = {}, retry = true) {
  const token = await auth.accessToken();
  const response = await fetch(`${API_ROOT}${path}`, {
    method: options.method || "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
    body: options.body ? JSON.stringify(options.body) : undefined,
    redirect:"error", signal: AbortSignal.timeout(40000),
  });
  if (response.status === 401 && retry) {
    if(auth.token?.value===token)auth.token=null;
    return request(path, options, false);
  }
  const text = await response.text();
  let payload;
  try { payload = text ? JSON.parse(text) : {}; }
  catch { payload = { raw: text }; }
  if (!response.ok) {
    const detail = payload?.error?.message || text || response.statusText;
    const error = new Error(`Merchant API ${response.status}: ${detail}`);
    error.status = response.status;
    error.payload = payload;
    throw error;
  }
  return payload;
}

async function callTool(name, args) {
  const params = new URLSearchParams();
  let id;
  switch (name) {
    case "list_accounts":
      addPaging(params, args);
      if (args.filter) params.set("filter", String(args.filter));
      return request(`/accounts/v1/accounts?${params}`);
    case "get_account":
      id = normalizeAccountId(args.account_id);
      return request(`/accounts/v1/accounts/${id}`);
    case "list_subaccounts":
      id = normalizeAccountId(args.account_id);
      addPaging(params, args);
      return request(`/accounts/v1/accounts/${id}:listSubaccounts?${params}`);
    case "list_account_issues":
      id = normalizeAccountId(args.account_id);
      addPaging(params, args);
      if (args.language_code) params.set("languageCode", String(args.language_code));
      return request(`/accounts/v1/accounts/${id}/issues?${params}`);
    case "list_product_statuses":
      id = normalizeAccountId(args.account_id);
      addPaging(params, args, 250);
      if (args.filter) params.set("filter", String(args.filter));
      return request(`/issueresolution/v1/accounts/${id}/aggregateProductStatuses?${params}`);
    case "list_products":
      id = normalizeAccountId(args.account_id);
      addPaging(params, args);
      return request(`/products/v1/accounts/${id}/products?${params}`);
    case "list_data_sources":
      id = normalizeAccountId(args.account_id);
      addPaging(params, args);
      return request(`/datasources/v1/accounts/${id}/dataSources?${params}`);
    case "search_reports":
      id = normalizeAccountId(args.account_id);
      addPaging(params, args);
      return request(`/reports/v1/accounts/${id}/reports:search`, {
        method: "POST",
        body: { query: String(args.query),pageSize:Number(params.get("pageSize")),...(args.page_token?{pageToken:args.page_token}:{}) },
      });
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function resultText(value) {
  return { content: [{ type: "text", text: JSON.stringify(value) }] };
}

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

async function handle(message) {
  if (message.method === "initialize") {
    send({ jsonrpc: "2.0", id: message.id, result: {
      protocolVersion: message.params?.protocolVersion || DEFAULT_PROTOCOL,
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: "google-merchant", version: "0.1.0" },
      instructions: "Read-only Google Merchant Center access. No tools modify Merchant Center data.",
    } });
    return;
  }
  if (message.method === "tools/list") {
    send({ jsonrpc: "2.0", id: message.id, result: { tools } });
    return;
  }
  if (message.method === "tools/call") {
    try {
      const value = await callTool(message.params?.name, message.params?.arguments || {});
      send({ jsonrpc: "2.0", id: message.id, result: resultText(value) });
    } catch (error) {
      send({ jsonrpc: "2.0", id: message.id, result: {
        content: [{ type: "text", text: JSON.stringify({ error: error.message, status: error.status || null }, null, 2) }],
        isError: true,
      } });
    }
    return;
  }
  if (message.id !== undefined && !String(message.method || "").startsWith("notifications/")) {
    send({ jsonrpc: "2.0", id: message.id, error: { code: -32601, message: "Method not found" } });
  }
}

readline.createInterface({ input: process.stdin }).on("line", (line) => {
  if (!line.trim()) return;
  let message;
  try { message = JSON.parse(line); }
  catch { return; }
  Promise.resolve(handle(message)).catch((error) => {
    if (message.id !== undefined) send({ jsonrpc: "2.0", id: message.id, error: { code: -32603, message: error.message } });
  });
});
