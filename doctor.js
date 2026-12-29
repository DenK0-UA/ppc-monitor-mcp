"use strict";
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const {configure,configDir,executable,adsToken}=require("./plugin/server/platform");
const {client}=require("./plugin/server/client");
const {clientConfig}=require("./plugin/server/config");
const {links,checkAds}=require("./plugin/server/onboarding");
async function check(label,fn,hint){
 try{await fn();console.log("OK   "+label);return true}
 catch{console.error("FAIL "+label+" — "+hint);process.exitCode=1;return false}
}
function assert(ok){if(!ok)throw Error("check failed")}
function writable(dir){
 fs.mkdirSync(dir,{recursive:true,mode:0o700});
 const probe=path.join(dir,".probe-"+require("node:crypto").randomUUID());
 fs.writeFileSync(probe,"",{flag:"wx",mode:0o600});fs.unlinkSync(probe);
}
async function live(service,fn){
 const c=client(service,{quiet:true});
 try{await fn(c)}finally{c.close()}
}
async function main(){
 const [mode,slug]=process.argv.slice(2);
 if(mode && (mode!=="--live"||!slug))throw Error("Usage: node doctor.js [--live SLUG]");
 if(!await check("settings",configure,"Check settings.json and absolute paths"))return;
 const env=process.env;
 await check("Node "+process.versions.node,()=>{const [a,b]=process.versions.node.split(".").map(Number);assert(a>22||a===22&&b>=14)},"Use Node 22.14+");
 if(spawnSync("uv",["--version"]).status!==0)console.log("INFO uv missing. Needed only for native installation.");
 for(const service of ["analytics","ads"])await check(service+" executable",()=>{
   const bin=executable(service);
   fs.accessSync(bin,fs.constants.X_OK);
   if(process.platform!=="win32"){
     const fd=fs.openSync(bin,"r");
     try{
       const buf=Buffer.alloc(512);fs.readSync(fd,buf,0,512,0);
       const first=buf.toString().split("\n")[0];
       if(first.startsWith("#!/"))fs.accessSync(first.slice(2).split(" ")[0],fs.constants.X_OK);
     }finally{fs.closeSync(fd)}
   }
 },"Check Python runtime and paths, or run node setup.js --install");
 await check("Cloud project",()=>assert(env.GOOGLE_PROJECT_ID&&env.GOOGLE_PROJECT_ID!=="replace-with-project-id"),"Set GOOGLE_PROJECT_ID in settings.json");
 await check("OAuth ADC file",()=>{
   const a=JSON.parse(fs.readFileSync(env.GOOGLE_APPLICATION_CREDENTIALS,"utf8").replace(/^\uFEFF/,""));
   assert(a.type==="authorized_user"&&a.client_id&&a.client_secret&&a.refresh_token);
 },"See docs/google.md for Desktop OAuth login");
 await check("Ads developer token format",()=>adsToken({...env}),"Set ads-token in the private config directory or use Keychain");
 await check("Ads access mode",()=>assert(env.GOOGLE_ADS_ACCESS_MODE==="direct"||/^\d{10}$/.test(env.GOOGLE_ADS_LOGIN_CUSTOMER_ID)),"Set direct mode or a 10-digit manager ID");
 await check("Report directory",()=>writable(env.PPC_REPORTS_DIR||path.join(os.homedir(),"PPC-Reports")),"Check PPC_REPORTS_DIR permissions");
 await check("Local data directory",()=>writable(require("./plugin/server/storage").dir("diagnostics")),"Check PPC_DATA_DIR permissions");
 if(!mode){console.log("Offline checks only. To verify Google reads use --live SLUG.");return}
 let ids;
 if(!await check("Client",()=>{ids=clientConfig(slug)},"Run node setup.js --discover and select a client"))return;
 const {property_id,account_id,ads_id}=ids;
 await check("GA4 Data API",()=>live("analytics",async c=>{
   const r=await c.call("ga4_compare_periods",{property_id,preview:0});assert(r.tables?.length===2);
 }),"Check Analytics Data API, property access and scopes");
 await check("GA4 direct Ads link",()=>live("analytics",async c=>{
   assert(links(await c.call("list_google_ads_links",{property_id:Number(property_id)})).some(r=>r.id===ads_id));
 }),"Check Analytics Admin API and direct advertiser link");
 await check("Ads customer",()=>live("ads",c=>checkAds(c,ads_id)),"Check developer token, access mode and advertiser ID");
 await check("Merchant account",()=>live("merchant",async c=>assert(String((await c.call("get_account",{account_id})).accountId)===account_id)),"Check Merchant registration, access and account ID");
}
main().catch(()=>{console.error("Run node doctor.js or node doctor.js --live SLUG");process.exitCode=1});
