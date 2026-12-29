"use strict";
const test = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const {spawnSync} = require("node:child_process");
const root = fs.mkdtempSync(path.join(os.tmpdir(),"ppc test "));
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));
process.env.PPC_CONFIG_DIR=root;
process.env.PPC_REPORTS_DIR=path.join(root,"reports");
process.env.PPC_DATA_DIR=path.join(root,"data");
test("portable report output and safe client paths",()=>{
  const {publish}=require("../plugin/server/monitor");
  const r={name:"demo",date:"2026-01-01",errors:[]};
  publish(r);publish(r);
  assert.match(fs.readFileSync(path.join(root,"reports","demo","monitoring","latest.md"),"utf8"),/Demo/);
  assert.throws(()=>publish({...r,name:"../demo"}));
});
test("real launcher initializes Merchant over stdio without network or credentials",()=>{
  const adc=path.join(root,"adc.json");
  fs.writeFileSync(adc,"{}");
  const result=spawnSync(process.execPath,[path.resolve(__dirname,"../plugin/server/platform.js"),"merchant"],{
    env:{...process.env,GOOGLE_PROJECT_ID:"test",GOOGLE_APPLICATION_CREDENTIALS:adc},
    input:JSON.stringify({jsonrpc:"2.0",id:1,method:"initialize",params:{}})+"\n",encoding:"utf8",timeout:15000});
  assert.equal(result.status,0,result.stderr);
  assert.match(JSON.parse(result.stdout).result.serverInfo.name,/merchant/);
});
test("schedule preview never registers a job and requires an active client",()=>{
  fs.writeFileSync(path.join(root,"clients.json"),JSON.stringify({demo:{status:"active",ads_id:"1",property_id:"2",account_id:"3"}}));
  const result=spawnSync(process.execPath,[path.resolve(__dirname,"../schedule.js"),"demo","--preview"],{encoding:"utf8"});
  assert.equal(result.status,0,result.stderr);
  const spec=JSON.parse(result.stdout);
  assert.equal(spec.hour,13);
  assert.deepEqual(spec.args.slice(-2),["demo","--scheduled"]);
});
test("container clock rolls over at 13:00 local time",()=>{
  const {nextRun}=require("../plugin/server/daily");
  const noon=new Date(2026,11,31,12,59);
  assert.equal(nextRun(noon).getTime()-noon.getTime(),60000);
  assert.equal(nextRun(nextRun(noon)).getTime(),new Date(2027,0,1,13).getTime());
});
test("native task definitions can be generated without installing a job",()=>{
  const cp=require("node:child_process");
  const base=fs.mkdtempSync(path.join(root,"mock-"));
  const config=path.join(base,"cfg");
  fs.mkdirSync(config);
  fs.writeFileSync(path.join(config,"clients.json"),JSON.stringify({demo:{status:"active",ads_id:"1",property_id:"2",account_id:"3"}}));
  const fixture=`
    const cp=require("node:child_process"), orig=cp.execFileSync;
    cp.execFileSync=(command,args,opts)=>{
      if(command==="/usr/bin/plutil")return orig(command,args,opts);
      if(command==="powershell.exe"){
        const script=Buffer.from(args.at(-1),"base64").toString("utf16le");
        orig(command,["-NoProfile","-NonInteractive","-Command","$ErrorActionPreference='Stop'; [void][ScriptBlock]::Create($env:PPC_BODY)"],{env:{...process.env,PPC_BODY:script}});
      }
      console.log(command);
    };
    process.argv=["node","schedule.js","demo","--schedule-only"];
    require("./schedule.js");
  `;
  const r=cp.spawnSync(process.execPath,["-e",fixture],{cwd:path.resolve(__dirname,".."),
    env:{...process.env,HOME:base,USERPROFILE:base,XDG_CONFIG_HOME:base,PPC_CONFIG_DIR:config},encoding:"utf8"});
  assert.equal(r.status,0,r.stderr);
  assert.match(r.stdout,/systemctl|launchctl|powershell/);
  if(process.platform==="linux"){
    const file=path.join(base,"systemd/user/local.ppc-monitor.demo.timer");
    assert.match(fs.readFileSync(file,"utf8"),/13:00:00/);
  }
});
