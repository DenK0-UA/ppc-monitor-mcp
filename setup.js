"use strict";
const fs=require("node:fs"),path=require("node:path");
const {spawnSync}=require("node:child_process");
const {configDir,configure}=require("./plugin/server/platform");
const {read,save,hosts,discover}=require("./plugin/server/onboarding");
const tools=[
 ["PPC_ANALYTICS_BIN","analytics-mcp","analytics-mcp==0.7.0"],
 ["PPC_ADS_BIN","google-ads-mcp","git+https://github.com/googleads/google-ads-mcp.git@ebca788d2bd842b4958570b9b95ff665cd10006a"]
];
function run(command,args,env=process.env){
 const result=spawnSync(command,args,{env,stdio:"inherit",windowsHide:true});
 if(result.error||result.status!==0)throw Error(command+" failed. Check prerequisites in README.md.");
}
function install(){
 const settings=read("settings.json");
 const dir=path.join(configDir,"runtime");
 const env={...process.env,UV_TOOL_DIR:path.join(dir,"tools"),UV_TOOL_BIN_DIR:path.join(dir,"bin")};
 for(const [key,name,spec] of tools){
   const dest=path.join(env.UV_TOOL_BIN_DIR,name+(process.platform==="win32"?".exe":""));
   if(settings[key]&&settings[key]!==dest){
     console.log("Preserved custom "+key);continue;
   }
   run("uv",["tool","install","--python","3.12",spec],env);
   fs.accessSync(dest,fs.constants.X_OK);
   settings[key]=dest;
   save("settings.json",settings);
 }
}
function login(){
 const file=path.join(configDir,"desktop-client.json");
 if(!fs.existsSync(file))throw Error("Download Desktop OAuth client as desktop-client.json in the private configuration directory. See docs/google.md.");
 const cloud=path.join(configDir,"gcloud");
 const adc=path.join(cloud,"application_default_credentials.json");
 if(fs.existsSync(adc))throw Error("Private ADC already exists. Reuse it or follow docs/google.md to renew.");
 const settings=read("settings.json");
 if(settings.GOOGLE_APPLICATION_CREDENTIALS||process.env.GOOGLE_APPLICATION_CREDENTIALS)
   throw Error("An explicit ADC path is already set. Review it before starting a new login.");
 fs.mkdirSync(cloud,{recursive:true,mode:0o700});
 const scopes=["adwords","analytics.readonly","content"].map(s=>"https://www.googleapis.com/auth/"+s);
 const args=["auth","application-default","login","--client-id-file="+file,"--scopes="+scopes.join(","),"--disable-quota-project"];
 const env={...process.env,CLOUDSDK_CONFIG:cloud};
 if(process.platform==="win32"){
   const ps="$ErrorActionPreference='Stop'; & gcloud.cmd auth application-default login ('--client-id-file='+$env:PPC_OAUTH_FILE) ('--scopes='+$env:PPC_SCOPES) --disable-quota-project; exit $LASTEXITCODE";
   run("powershell.exe",["-NoProfile","-Command",ps],{...env,PPC_OAUTH_FILE:file,PPC_SCOPES:scopes.join(",")});
 }else run("gcloud",args,env);
 fs.accessSync(adc,fs.constants.R_OK);
 save("settings.json",{...settings,GOOGLE_APPLICATION_CREDENTIALS:adc});
}
async function main(){
 process.umask(0o077);
 const mode=process.argv[2];
 if(mode==="--help"||mode==="-h"){
   process.stdout.write(fs.readFileSync(path.join(__dirname,"docs","commands.md"),"utf8"));
   return;
 }
 if(mode==="--skills"){
   const count=require("./plugin/server/skill-links").install(process.argv[3],process.argv[4]);
   console.log("New project skill links:",count);
   return;
 }
 fs.mkdirSync(configDir,{recursive:true,mode:0o700});
 console.log("Private config:",configDir);
 if(mode==="--install")return install();
 if(mode==="--login")return login();
 if(mode==="--hosts")return hosts();
 if(mode && mode!=="--discover")throw Error("Options: --install, --login, --hosts, --discover, --skills");
 if(!process.stdin.isTTY)throw Error("Use an interactive terminal for the wizard.");
 const ui=require("node:readline/promises").createInterface({input:process.stdin,output:process.stdout});
 const ask=async q=>(await ui.question(q+" ")).trim();
 const yes=async q=>/^y(es)?$/i.test(await ask(q+" [y/N]"));
 async function pick(label,rows){
   if(!rows.length)throw Error("No accessible "+label+" entries. Check roles and GA4 links.");
   const query=rows.length>15?(await ask(label+" filter (name or ID, Enter for all):")).toLowerCase():"";
   const matches=rows.filter(r=>(r.name+" "+r.id).toLowerCase().includes(query));
   if(!matches.length)throw Error("No matches. Run --discover again.");
   matches.forEach((r,i)=>console.log(i+1,r.name,r.id));
   const n=Number(await ask("Choose "+label+" number:"));
   if(!Number.isInteger(n)||!matches[n-1])throw Error("Invalid selection. No client saved.");
   return matches[n-1];
 }
 try{
  if(!mode){
   if(await yes("Install the pinned Ads and Analytics tools with uv in a private directory?"))install();
   const settings=read("settings.json");
   const project=await ask("Google Cloud project ID (Enter to keep existing):");
   if(project)settings.GOOGLE_PROJECT_ID=project;
   const manager=await ask("Manager ID (10 digits), direct, or Enter to keep existing:");
   if(manager==="direct"){settings.GOOGLE_ADS_ACCESS_MODE="direct";delete settings.GOOGLE_ADS_LOGIN_CUSTOMER_ID}
   else if(manager){
     if(!/^\d{10}$/.test(manager))throw Error("Invalid manager ID");
     settings.GOOGLE_ADS_ACCESS_MODE="mcc";settings.GOOGLE_ADS_LOGIN_CUSTOMER_ID=manager;
   }
   save("settings.json",settings);
   hosts();
   console.log("Generated mcp.generated.json and codex.generated.toml. See docs/hosts.md.");
   console.log("PPC skills are available through the gateways. Project links are optional. See docs/skills.md.");
   if(await yes("Start a new private Google OAuth login with desktop-client.json?"))login();
   console.log("Provide the Ads token locally via ads-token, environment or macOS Keychain. Never paste it into this wizard.");
   if(!await yes("List available Google accounts now using read-only requests?"))return;
  }
  configure();
  const result=await discover(pick);
  console.log("GA4 / Ads / Merchant:",result.names.join(" / "));
  console.log(result.ids);
  console.log("Check the store yourself. Merchant account ownership cannot be inferred from a name.");
  const slug=await ask("New client slug (lowercase, e.g. shop-a):");
  if(!/^[a-z0-9][a-z0-9_-]{0,62}$/.test(slug)||/^(con|prn|aux|nul|com\d|lpt\d)$/.test(slug))throw Error("Invalid slug");
  if(!await yes("Save this selection for manual reports only?"))return;
  const clients=read("clients.json");
  if(Object.hasOwn(clients,slug))throw Error("Client already exists. Choose another slug.");
  clients[slug]={status:"one-time",...result.ids};
  save("clients.json",clients);
  console.log("Next: node doctor.js --live "+slug);
 }finally{ui.close()}
}
if(require.main===module)main().catch(e=>{console.error(e.message.slice(0,350));process.exitCode=1});
