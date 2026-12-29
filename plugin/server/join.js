"use strict";
const {client}=require("./client"),{ga4}=require("./ga4");
function join(products,ads,analytics){
 const map=new Map();
 function row(id){
   if(!map.has(id))map.set(id,{id,merchant:[],ads:false,ga4:false,cost:0,clicks:0,impressions:0,conversions:0,adsValue:0,units:0,itemRevenue:0});
   return map.get(id);
 }
 for(const p of products)row(p.id).merchant.push([p.language,p.label,p.status]);
 for(const r of ads){
   const x=row(r["segments.product_item_id"]);x.ads=true;
   for(const [k,v] of Object.entries({cost:"cost_micros",clicks:"clicks",impressions:"impressions",conversions:"conversions",adsValue:"conversions_value"}))x[k]+=Number(r["metrics."+v]||0)/(k==="cost"?1e6:1);
 }
 for(const [id,,,units,revenue] of analytics){
   const x=row(id);x.ga4=true;x.units+=units;x.itemRevenue+=revenue;
 }
 const rows=[...map.values()].sort((a,b)=>b.cost-a.cost);
 for(const r of rows){
  r.roas=r.cost&&r.ga4?r.itemRevenue/r.cost:null;
  r.flags=[];
  if(!r.merchant.length)r.flags.push("no_exact_merchant_id");
  if(r.cost&&!r.units)r.flags.push("spend_no_matched_units");
  if(r.units&&!r.impressions)r.flags.push("units_no_matched_impressions");
  if(r.units&&r.merchant.some(m=>m[2]==="disapproved"))r.flags.push("sold_now_disapproved");
 }
 return rows;
}
async function reconcile(a,read,api){
 const links=await read("list_google_ads_links",{property_id:Number(a.property_id)});
 if(!links.some(l=>String(l.customer_id??l.customerId)===a.ads_id))throw Error("No direct GA4 Ads link");
 const ads=client("ads"),mc=client("merchant");
 try{
 const query=(resource,fields,conditions=[])=>ads.call("search_search",{customer_id:a.ads_id,resource,fields,conditions,limit:a.limit+1});
 const [catalog,perf,customer,analytics]=await Promise.all([
   mc.call("gmc_products",{account_id:a.account_id,limit:a.limit,preview:a.limit,fresh:true}),
   query("shopping_performance_view",["segments.product_item_id","segments.product_merchant_id","metrics.impressions","metrics.clicks","metrics.cost_micros","metrics.conversions","metrics.conversions_value"],["segments.date BETWEEN '"+a.start+"' AND '"+a.end+"'","segments.product_merchant_id = "+a.account_id]),
   query("customer",["customer.currency_code","customer.time_zone"]),
   ga4("paid_products",a,api)
 ]);
 const t=analytics.tables[0],currency=customer.result[0]["customer.currency_code"];
 if(!currency||currency!==t.metadata.currencyCode)throw Error("Currency mismatch");
 if(catalog.truncated||catalog.previewLimited||perf.result.length>a.limit||t.truncated)throw Error("Incomplete join. Raise limit.");
 const rows=join(catalog.rows,perf.result,t.rows);
 const attributed=analytics.tables[1];
 const attribution=Object.fromEntries(attributed.columns.map((key,i)=>[key,attributed.rows[0]?.[i]??null]));
 attribution.roas=attribution.advertiserAdCost?attribution.totalRevenue/attribution.advertiserAdCost:null;
 return {rows,attribution,summary:{currency,adsZone:customer.result[0]["customer.time_zone"],gaZone:t.metadata.timeZone,sku:rows.length,ads:perf.result.length,ga4:t.rows.length,matchedAds:rows.filter(r=>r.ads&&r.merchant.length).length,matchedGA4:rows.filter(r=>r.ga4&&r.merchant.length).length,cost:rows.reduce((s,r)=>s+r.cost,0),itemRevenue:rows.reduce((s,r)=>s+r.itemRevenue,0)},range:analytics.range,metadata:t.metadata,note:"UA Shopping, exact offer IDs across languages. Ads conversions vs GA4 session Ads item units are distinct. ROAS is indicative. No Ads rows cannot confirm Merchant link."};
 }finally{ads.close();mc.close()}
}
module.exports={join,reconcile};
