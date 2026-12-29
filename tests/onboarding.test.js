"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {spawnSync}=require("node:child_process");
const {discover,merchants,properties,links}=require("../plugin/server/onboarding");
const base=fs.mkdtempSync(path.join(os.tmpdir(),"setup test "));
test.after(()=>fs.rmSync(base,{recursive:true,force:true}));
function cli(script,args,env={}){
 return spawnSync(process.execPath,[path.join(__dirname,"..",script),...args],{encoding:"utf8",env:{...process.env,PPC_CONFIG_DIR:base,PPC_DATA_DIR:path.join(base,"data"),PPC_REPORTS_DIR:path.join(base,"reports"),GOOGLE_APPLICATION_CREDENTIALS:path.join(base,"absent.json"),GOOGLE_ADS_DEVELOPER_TOKEN:"not-a-token",...env}});
}
test("host generation uses absolute paths and no credentials",()=>{
 const r=cli("setup.js",["--hosts"]);assert.equal(r.status,0,r.stderr);
 const data=fs.readFileSync(path.join(base,"mcp.generated.json"),"utf8");
 const servers=JSON.parse(data).mcpServers;
 assert.equal(Object.keys(servers).length,3);
 assert(!data.includes("not-a-token"));
 for(const s of Object.values(servers)){
  assert(path.isAbsolute(s.command)&&fs.existsSync(s.args[0]));
  assert.equal(s.env.PPC_ALLOW_WRITES,"0");
 }
 assert.match(fs.readFileSync(path.join(base,"codex.generated.toml"),"utf8"),/mcp_servers.ppc-ga4/);
});
test("offline doctor identifies missing credentials without disclosing inputs",()=>{
 const r=cli("doctor.js",[]);assert.equal(r.status,1);
 assert.match(r.stderr,/ADC file/);assert.match(r.stderr,/developer token/);
 assert(!r.stderr.includes("not-a-token"));
});
test("login refuses absent OAuth client before invoking gcloud",()=>{
 const r=cli("setup.js",["--login"]);assert.equal(r.status,1);assert.match(r.stderr,/desktop-client.json/);
});
test("discovery accepts API casing, filters invalid identifiers and control characters",()=>{
 assert.deepEqual(properties([{propertySummaries:[{property:"properties/123",displayName:"A\nB"},{property:"x"}]}]),[{id:"123",name:"A B"}]);
 assert.equal(links({result:[{customer_id:"42"}]})[0].id,"42");
});
test("merchant pagination rejects a looping cursor",async()=>{
 await assert.rejects(merchants({call:async()=>({nextPageToken:"abc"})}),/Repeated/);
});
test("discovery verifies all three services and closes them",async()=>{
 const closed=[];
 const fake=service=>({close:()=>closed.push(service),call:async name=>({
  get_account_summaries:[{property_summaries:[{property:"properties/1",display_name:"Demo"}]}],
  list_google_ads_links:[{customerId:"2"}],
  search_search:{result:[{"customer.id":2,"customer.descriptive_name":"Shop"}]},
  list_accounts:{accounts:[{accountId:"3",accountName:"Store"}]},get_account:{accountId:"3"}
 })[name]});
 const r=await discover((name,rows)=>rows[0],fake);
 assert.deepEqual(r.ids,{ads_id:"2",property_id:"1",account_id:"3"});
 assert.deepEqual(closed,["analytics","ads","merchant"]);
});
test("help is offline and leaves a fresh profile untouched",()=>{
  const target=path.join(base,"no-settings");
  for(const flag of ["-h","--help"]){
    const result=cli("setup.js",[flag],{PPC_CONFIG_DIR:target});
    assert.equal(result.status,0,result.stderr);
    assert.equal(result.stdout,fs.readFileSync(path.join(__dirname,"../docs/commands.md"),"utf8"));
    assert(!fs.existsSync(target));
  }
});
