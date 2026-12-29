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
