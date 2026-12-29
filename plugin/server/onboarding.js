"use strict";
const fs = require("node:fs"), path = require("node:path");
const {configDir} = require("./platform");
const {client} = require("./client");

function read(file) {
  const target = path.join(configDir,file);
  if (!fs.existsSync(target)) return {};
  let data;
  try { data=JSON.parse(fs.readFileSync(target,"utf8").replace(/^\uFEFF/,"")); }
  catch { throw Error("Check JSON and permissions in "+file); }
  if(!data || Array.isArray(data) || typeof data!=="object") throw Error("Expected object in "+file);
  return data;
}
function write(file, data) {
  fs.mkdirSync(configDir,{recursive:true,mode:0o700});
  const dest=path.join(configDir,file);
  const tmp=dest+"."+require("node:crypto").randomUUID();
  fs.writeFileSync(tmp,data,{flag:"wx",mode:0o600});
  fs.renameSync(tmp,dest);
}
function save(file,data){write(file,JSON.stringify(data,null,2)+"\n")}
function safe(value) {
  return String(value??"").replace(/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/g," ").slice(0,100);
}
function list(r) {
  const v=r?.result??r;
  return Array.isArray(v)?v:v?[v]:[];
}
function choices(rows) {
  return [...new Map(rows.filter(r=>/^\d+$/.test(r.id)).map(r=>[r.id,r])).values()];
}
function properties(data) {
  return choices(list(data).flatMap(a=>(a.property_summaries??a.propertySummaries??[]).map(p=>({
    id:String(p.property).replace(/^properties\//,""),name:safe(p.display_name??p.displayName)
  }))));
}
function links(data) {
  return choices(list(data).map(row=>({id:String(row.customer_id??row.customerId),name:"Linked Google Ads"})));
}
async function merchants(mc) {
  const rows=[],seen=new Set();
  let token;
  do {
    const page=await mc.call("list_accounts",{page_size:250,...(token?{page_token:token}:{})});
    for(const a of page.accounts||[])rows.push({id:String(a.accountId??a.name?.split("/").pop()),name:safe(a.accountName)});
    token=page.nextPageToken;
    if(token&&seen.has(token))throw Error("Repeated account page token");
    seen.add(token);
  }while(token);
  return choices(rows);
}
async function checkAds(ads,id) {
  const r=await ads.call("search_search",{customer_id:id,resource:"customer",fields:["customer.id","customer.descriptive_name","customer.manager"],limit:1});
  const row=list(r)[0];
  if(String(row?.["customer.id"])!==id||row["customer.manager"]===true)throw Error("Select an accessible advertiser, not a manager");
  return safe(row["customer.descriptive_name"]);
}
async function discover(pick,create=client) {
  const ga=create("analytics",{quiet:true});
  let property,adsId;
  try {
    property=await pick("GA4",properties(await ga.call("get_account_summaries",{})));
    adsId=await pick("Ads",links(await ga.call("list_google_ads_links",{property_id:Number(property.id)})));
  } finally {ga.close()}
  const ads=create("ads",{quiet:true});
  let advertiser;
  try {advertiser=await checkAds(ads,adsId.id)}finally{ads.close()}
  const mc=create("merchant",{quiet:true});
  try {
    const shop=await pick("Merchant",await merchants(mc));
    const account=await mc.call("get_account",{account_id:shop.id});
    if(String(account.accountId)!==shop.id)throw Error("Merchant ID mismatch");
    return {ids:{property_id:property.id,ads_id:adsId.id,account_id:shop.id},
      names:[property.name,advertiser,shop.name]};
  } finally {mc.close()}
}
function hosts() {
  const servers={},toml=[];
  for(const [name,service] of [["ppc-ads","ads"],["ppc-ga4","analytics"],["ppc-merchant","merchant"]]){
    const args=[path.join(__dirname,"platform.js"),service];
    const env={PPC_CONFIG_DIR:configDir,PPC_ALLOW_WRITES:"0"};
    servers[name]={command:process.execPath,args,env};
    toml.push("[mcp_servers."+name+"]","command = "+JSON.stringify(process.execPath),
      "args = "+JSON.stringify(args),"startup_timeout_sec = 60","tool_timeout_sec = 360",
      "[mcp_servers."+name+".env]","PPC_CONFIG_DIR = "+JSON.stringify(configDir),'PPC_ALLOW_WRITES = "0"',"");
  }
  save("mcp.generated.json",{mcpServers:servers});
  write("codex.generated.toml",toml.join("\n"));
}
module.exports={read,save,hosts,discover,properties,links,merchants,checkAds};
