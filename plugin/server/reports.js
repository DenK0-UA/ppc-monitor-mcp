"use strict";
const {ga4}=require("./ga4"),{gmc}=require("./gmc"),{csv}=require("./storage");
const str={type:"string"},id={type:"string",pattern:"^[0-9]+$"},bool={type:"boolean"};
const names={
 analytics:"compare_periods anomalies ecommerce_funnel tracking_health attribution_audit product_performance batch_report ads_reconciliation",
 merchant:"health_check data_sources_health feed_audit disapproved_products limited_products product_changes zero_impressions price_competitiveness report products"
};
const descriptions = {
  compare_periods: "Compare sessions, users, purchases and revenue with the immediately preceding equal-length period. Percentage change is null for a zero baseline.",
  anomalies: "Flag week-over-week or custom period changes of at least 30% and activity after zero. Includes daily data. These flags are not diagnoses.",
  ecommerce_funnel: "Count users in the closed sequence view_item, add_to_cart, begin_checkout, purchase. This differs from total orders.",
  tracking_health: "Check for missing ecommerce events, repeated transaction IDs and purchases without positive revenue. Treat results as leads for investigation.",
  attribution_audit: "Review session sources and channels including referrals, Direct and Unassigned. This is session attribution.",
  product_performance: "Report item views, additions to cart, units purchased and item revenue by GA4 item ID across channels.",
  batch_report: "Submit 1–5 GA4 REST RunReportRequest objects in reports. The gateway controls property and pagination. Individual dateRanges override the default.",
  ads_reconciliation: "Match Merchant offers to Ads Shopping spend and GA4 session item revenue by exact ID across languages. Requires a direct GA4–Ads link and matching currencies. Shopping status uses UA. Keep attributed totals separate.",
  health_check: "Read current account issues, aggregate statuses across destinations and latest feed uploads. Check nested errors and truncation. No CSV export.",
  data_sources_health: "Inspect current sources and the latest upload for each file feed. Non-file sources have no upload status.",
  feed_audit: "List offers with missing attributes or Merchant issues. Missing optional fields alone do not indicate disapproval.",
  disapproved_products: "List currently disapproved Shopping offers with issue details. The status summary covers the scanned catalog.",
  limited_products: "Find currently approved Shopping offers with demotion issues for the selected country.",
  product_changes: "Compare current offers with the latest local snapshot at least days old (default 1). A null baseline means no comparison. save=true replaces today's local snapshot for this account. Keep the same country across snapshots.",
  zero_impressions: "Find currently eligible offers without recorded ad impressions by offer ID. Country selects present eligibility. Impression data spans countries and languages.",
  price_competitiveness: "Retrieve available Merchant price benchmarks for the selected country. Empty results can mean no benchmark coverage.",
  report: "Run a read-only Merchant Center Query Language SELECT supplied in query. Include any date and country filters in the query.",
  products: "List current processed offers, language, feed label, availability, price and Shopping status. Multiple offers may share an ID."
};
function describe(name, service) {
  const notes = [descriptions[name]];
  if (service === "analytics" || name === "zero_impressions")
    notes.push("Use inclusive YYYY-MM-DD start/end. Default is the last seven complete Kyiv days.");
  if (service === "merchant" && !["health_check","data_sources_health","report"].includes(name))
    notes.push("Use a two-letter uppercase country code (default UA).");
  if (name !== "health_check")
    notes.push("preview defaults to 100 rows. export_csv=true saves fetched rows locally.");
  notes.push("fresh=true bypasses the report cache.");
  return notes.join(" ");
}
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
  return {name:group+n,description:describe(n,service),inputSchema:{type:"object",properties,required,additionalProperties:false},annotations:{readOnlyHint:false,destructiveHint:false}};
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
