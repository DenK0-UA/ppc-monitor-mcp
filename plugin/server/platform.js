"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {execFileSync} = require("node:child_process");
const home = os.homedir();
const configDir = process.env.PPC_CONFIG_DIR || path.join(home, ".config", "ppc-monitor-mcp");
if (!path.isAbsolute(configDir)) throw Error("Use an absolute PPC_CONFIG_DIR");

function configure() {
  const file = path.join(configDir, "settings.json");
  const env = process.env;
  if (fs.existsSync(file)) {
    const settings = JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    for (const key of ["GOOGLE_PROJECT_ID","GOOGLE_ADS_ACCESS_MODE","GOOGLE_ADS_LOGIN_CUSTOMER_ID",
      "GOOGLE_APPLICATION_CREDENTIALS","PPC_REPORTS_DIR","PPC_DATA_DIR","PPC_ADS_BIN","PPC_ANALYTICS_BIN"]) {
      if (typeof settings[key] === "string") env[key] ??= settings[key];
    }
  }
  const cloud = env.CLOUDSDK_CONFIG || (process.platform === "win32"
    ? path.join(env.APPDATA || path.join(home,"AppData","Roaming"), "gcloud")
    : path.join(home, ".config", "gcloud"));
  env.GOOGLE_APPLICATION_CREDENTIALS ||= path.join(cloud, "application_default_credentials.json");
  env.GOOGLE_PROJECT_ID ||= env.GOOGLE_CLOUD_PROJECT || "";
  env.GOOGLE_CLOUD_PROJECT ||= env.GOOGLE_PROJECT_ID;
  for (const key of ["PPC_DATA_DIR","PPC_REPORTS_DIR","GOOGLE_APPLICATION_CREDENTIALS"]) {
    if (env[key] && !path.isAbsolute(env[key])) throw Error("Expected absolute path for "+key);
  }
}
function executable(service) {
  const ads = service === "ads";
  const override = process.env[ads ? "PPC_ADS_BIN" : "PPC_ANALYTICS_BIN"];
  if (override) {
    if (!path.isAbsolute(override) || !fs.existsSync(override)) throw Error("Invalid MCP executable path");
    return override;
  }
  const bin = (ads ? "google-ads-mcp" : "analytics-mcp") + (process.platform==="win32"?".exe":"");
  for (const folder of [path.join(home,".local","bin"), ...(process.env.PATH||"").split(path.delimiter)]) {
    if (!path.isAbsolute(folder)) continue;
    const candidate=path.join(folder,bin);
    if (fs.existsSync(candidate)) return candidate;
  }
  throw Error("Install "+bin+" or configure its full path");
}
function launch(service) {
  configure();
  if (!["ads","analytics","merchant"].includes(service)) throw Error("Use ads, analytics or merchant");
  const env=process.env;
  if (!fs.existsSync(env.GOOGLE_APPLICATION_CREDENTIALS)) throw Error("Missing authorized-user ADC");
  if (!env.GOOGLE_PROJECT_ID) throw Error("Set GOOGLE_PROJECT_ID");
  if (service==="ads") {
    if (env.GOOGLE_ADS_ACCESS_MODE==="direct") delete env.GOOGLE_ADS_LOGIN_CUSTOMER_ID;
    else if (!/^\d{10}$/.test(env.GOOGLE_ADS_LOGIN_CUSTOMER_ID)) throw Error("Set manager ID or direct mode");
    adsToken(env);
  } else delete env.GOOGLE_ADS_DEVELOPER_TOKEN;
  const merchant=service==="merchant";
  require("./gateway").start(service,merchant?process.execPath:executable(service),
    merchant?[path.join(__dirname,"merchant.js")]:[]);
}
if (require.main===module) {
  try { launch(process.argv[2]); } catch(e) { console.error(e.message);process.exitCode=1; }
}
module.exports={configure,configDir,executable};

function adsToken(env) {
    const tokenFile=path.join(configDir,"ads-token");
    if (!env.GOOGLE_ADS_DEVELOPER_TOKEN && fs.existsSync(tokenFile))
      env.GOOGLE_ADS_DEVELOPER_TOKEN=fs.readFileSync(tokenFile,"utf8").trim();
    if (!env.GOOGLE_ADS_DEVELOPER_TOKEN && process.platform==="darwin") {
      try {
        env.GOOGLE_ADS_DEVELOPER_TOKEN=execFileSync("/usr/bin/security",["find-generic-password","-a",os.userInfo().username,"-s","codex.google-ads.developer-token","-w"],{encoding:"utf8",stdio:["ignore","pipe","ignore"]}).trim();
      } catch {}
    }
    if (!/^[A-Za-z0-9_-]{20,30}$/.test(env.GOOGLE_ADS_DEVELOPER_TOKEN||"")) throw Error("Missing or invalid Ads developer token");
}
module.exports.adsToken=adsToken;
