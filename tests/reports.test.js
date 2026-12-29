"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {pages,product}=require("../plugin/server/gmc"),{join}=require("../plugin/server/join"),{delta}=require("../plugin/server/storage");
const {Reads}=require("../plugin/server/reads"),{ga4,compare}=require("../plugin/server/ga4"),{tools,options}=require("../plugin/server/reports");
test("short pages rely on cursor, stop at cap",async()=>{
 let calls=0;
 const p=await pages(async(n,a)=>{assert.equal(a.page_token,calls?String(calls):undefined);return {results:[++calls],nextPageToken:String(calls)}},'search_reports',{},'results',3);
 assert.deepEqual(p.rows,[1,2,3]);assert.equal(p.truncated,true);
 await assert.rejects(pages(async()=>({nextPageToken:"one"}),"a",{},"results",10),/Repeated/);
});
test("country, context and structured attributes",()=>{
 const p=product({productAttributes:{structuredTitle:{content:"name"},structuredDescription:{content:"text"}},productStatus:{destinationStatuses:[{reportingContext:"SHOPPING_ADS",approvedCountries:["UA"]}],itemLevelIssues:[{applicableCountries:["DE"],severity:"DEMOTED"}]}},"UA");
 assert.equal(p.status,"approved");assert(!p.missing.includes("title"));assert(!p.missing.includes("description"));
});
test("SKU variants never duplicate spend or lose leading zeros",()=>{
 const rows=join([{id:"01"},{id:"01"}],[{"segments.product_item_id":"01","metrics.cost_micros":2000000}],[["01",0,0,1,10],["1",0,0,2,30]]);
 assert.equal(rows.length,2);assert.equal(rows[0].roas,5);assert.equal(rows[0].merchant.length,2);
});
test("diff detects price edits, additions and removals",()=>{
 assert.deepEqual(delta({a:1,b:1},{b:2,c:1}).map(r=>r.change),["removed","changed","added"]);
});
test("read-only cache coalesces callers, refreshes and retries",async()=>{
 const r=new Reads();let n=0;
 const fetch=async()=>({http_status:++n===1?429:200});
 await Promise.all([1,2,3].map(()=>r.run("x",5000,fetch)));
 await r.run("x",5000,fetch);assert.equal(n,2);
 await r.run("x",5000,fetch,true);assert.equal(n,3);
});
test("bounded reads",async()=>{
 let active=0,max=0;
 const r=new Reads();
 await Promise.all(Array.from({length:10},()=>r.execute(async()=>{max=Math.max(max,++active);await new Promise(resolve=>setImmediate(resolve));active--;return {}})));
 assert.equal(max,3);
});
test("ISO validation, period boundaries, no division by zero",()=>{
 const t=tools("analytics")[0].inputSchema;
 const a=options({property_id:"1",start:"2026-01-01",end:"2026-01-07"},t);
 assert.equal(a.previousStart,"2025-12-25");assert.equal(compare({x:2},{x:0}).x.pct,null);
 assert.throws(()=>options({...a,limit:0},t));assert.throws(()=>options({property_id:"1",start:"2026-02-30"},t));
});
test("GA4 exact property, pagination and explicit truncation",async()=>{
 const a={property_id:"1",reports:[{property:"properties/2"}],limit:2};
 const r=await ga4("batch_report",a,async s=>{
  const q=s.body.requests[0];assert.equal(q.property,"properties/1");
  return {reports:[{metricHeaders:[{name:"sessions"}],rowCount:3,rows:[{metricValues:[{value:q.offset}]}]}]};
 });
 assert.deepEqual(r.tables[0].rows,[[0],[1]]);assert(r.tables[0].truncated);
});
test("funnel duplicate headers are aligned to values",async()=>{
 const r=await ga4("ecommerce_funnel",{property_id:"1"},async()=>({funnelTable:{metricHeaders:[{name:"users"},{name:"users"}],rows:[{metricValues:[{value:"10"}]}]}}));
 assert.deepEqual(r.tables[0].columns,["users"]);assert.equal(r.tables[0].total,1);
});
test("all report tools describe scope, defaults and local side effects",()=>{
 const list=["analytics","merchant"].flatMap(tools).filter(t=>!t.name.startsWith("ppc_"));
 assert.equal(list.length,18);
 const descriptions=new Map(list.map(t=>[t.name,t.description]));
 for(const [name,text] of descriptions){
  assert.ok(!text.includes("undefined")&&text.length>80,name);
  assert.equal(text.includes("YYYY-MM-DD"),name.startsWith("ga4_")||name==="gmc_zero_impressions",name);
 }
 assert.match(descriptions.get("gmc_product_changes"),/replaces today's local snapshot/);
 assert.match(descriptions.get("ga4_ads_reconciliation"),/direct GA4/);
});
