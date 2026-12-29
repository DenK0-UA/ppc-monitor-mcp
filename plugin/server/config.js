"use strict";
const path = require("node:path");
const fs = require("node:fs");
const home = require("node:os").homedir();
const configDir = path.join(home, ".config", "ppc-monitor-mcp");
function clientConfig(name, scheduled = false) {
  if (!name || !/^[a-z0-9][a-z0-9_-]*$/.test(name)) throw Error("Provide a client slug");
  const clients = JSON.parse(fs.readFileSync(path.join(configDir, "clients.json"), "utf8"));
  if (!Object.hasOwn(clients, name)) throw Error("Unknown client");
  const {status, ads_id, property_id, account_id} = clients[name];
  if (scheduled && status !== "active") return null;
  if (!["active", "one-time"].includes(status)) throw Error("Client is inactive");
  for (const id of [ads_id, property_id, account_id]) {
    if (typeof id !== "string" || !/^\d+$/.test(id)) throw Error("Supply numeric IDs as strings");
  }
  return {ads_id, property_id, account_id};
}
module.exports = {clientConfig, configDir};
