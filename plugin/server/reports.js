"use strict";
const {ga4}=require("./ga4"),{gmc}=require("./gmc"),{csv}=require("./storage");
const str={type:"string"},id={type:"string",pattern:"^[0-9]+$"},bool={type:"boolean"};
const names={
 analytics:"compare_periods anomalies ecommerce_funnel tracking_health attribution_audit product_performance batch_report ads_reconciliation",
 merchant:"health_check data_sources_health feed_audit disapproved_products limited_products product_changes zero_impressions price_competitiveness report products"
};
function tools(service){
 const group=service==="analytics"?"ga4_":"gmc_",key=service==="analytics"?"property_id":"account_id";
 return [...(names[service]?.split(" ").map(n=>{
  const properties={[key]:id,start:str,end:str,limit:{type:"integer",minimum:1,maximum:100000},fresh:bool,export_csv:bool,preview:{type:"integer",minimum:0,maximum:100000}};
  const required=[key];
  if(service==="merchant")Object.assign(properties,{country:str,page_size:{type:"integer",minimum:1,maximum:250}});
  if(n==="product_changes")Object.assign(properties,{save:bool,days:{type:"integer",minimum:1,maximum:365}});
  if(n==="report"){properties.query=str;required.push("query")}
  if(n==="ads_reconciliation"){properties.ads_id=id;properties.account_id=id;required.push("ads_id","account_id")}
  if(n==="batch_report"){properties.reports={type:"array",minItems:1,maxItems:5,items:{type:"object"}};required.push("reports")}
  return {name:group+n,description:n.replaceAll("_"," ")+". ISO start/end; defaults to previous 7 complete Kyiv days, UA Shopping, 10000 rows, preview 100. fresh bypasses cache. export_csv writes private local file."+(n==="product_changes"?" save writes daily local snapshot.":n==="batch_report"?" reports: REST RunReportRequest objects.":""),inputSchema:{type:"object",properties,required,additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false}};
 })||[]),{name:"ppc_"+service+"_diagnostics",description:"Read process stats or clear local caches",inputSchema:{type:"object",properties:{clear:bool},additionalProperties:false},annotations:{destructiveHint:false}}];
}
const day=86400000,iso=t=>new Date(t).toISOString().slice(0,10);
function options(input,schema){
 const today=Date.parse(new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Kyiv"}));
 const a={limit:10000,page_size:250,country:"UA",start:iso(today-7*day),end:iso(today-day),preview:100,...input};
 for(const k of schema.required)if(!Object.hasOwn(input,k))throw Error("Missing "+k);
 for(const [k,v] of Object.entries(input)){
  const p=schema.properties[k];
  if(!Object.hasOwn(schema.properties,k)||(p.type==="integer"?!Number.isInteger(v)||v<p.minimum||v>p.maximum:p.type==="array"?!Array.isArray(v):typeof v!==p.type)||p.pattern&&!new RegExp(p.pattern).test(v))throw Error("Invalid "+k);
 }
 for(const d of [a.start,a.end])if(!/^\d{4}-\d\d-\d\d$/.test(d)||iso(Date.parse(d))!==d)throw Error("Invalid date");
 if(a.end<a.start||!/^[A-Z]{2}$/.test(a.country))throw Error("Invalid range/country");
 a.previousEnd=iso(Date.parse(a.start)-day);a.previousStart=iso(2*Date.parse(a.start)-Date.parse(a.end)-day);
 return a;
}
function compact(out,a){
 if(Array.isArray(out.rows)){
   if(a.export_csv)out.csv=csv(out.columns?out.rows.map(r=>Object.fromEntries(out.columns.map((k,i)=>[k,r[i]]))):out.rows);
   out.count=out.rows.length;out.rows=out.rows.slice(0,a.preview);out.previewLimited=out.count>out.rows.length;
 }
 for(const t of out.tables||[])compact(t,a);
 return out;
}
async function report(tool,input,read,api){
 const a=options(input,tool.inputSchema),name=tool.name.slice(4);
 const out=name==="ads_reconciliation"?await require("./join").reconcile(a,read,api):tool.name.startsWith("ga4_")?await ga4(name,a,api):await gmc(name,a,read,api);
 return compact(out,a);
}
module.exports={tools,report,options,compact};
