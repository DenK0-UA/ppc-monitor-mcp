"use strict";
const metrics=["sessions","totalUsers","ecommercePurchases","purchaseRevenue"];
const spec=(dims=[],ms=metrics)=>({dimensions:dims.map(name=>({name})),metrics:ms.map(name=>({name}))});
function compare(now,before){
 return Object.fromEntries(Object.keys(now).map(k=>[k,{current:now[k],previous:before[k],pct:before[k]?100*(now[k]-before[k])/before[k]:null}]));
}
function table(r){
 const d=r.dimensionHeaders||[],m=(r.metricHeaders||[]).slice(0,r.rows?.[0]?.metricValues?.length??r.metricHeaders?.length);
 return {columns:[...d,...m].map(h=>h.name),rows:(r.rows||[]).map(row=>[...(row.dimensionValues||[]).map(v=>v.value),...row.metricValues.map(v=>Number(v.value))]),total:r.rowCount??r.rows?.length??0,metadata:r.metadata};
}
async function ga4(name,a,api){
 const property="properties/"+a.property_id;
 const range={startDate:a.start,endDate:a.end};
 const prev={startDate:a.previousStart,endDate:a.previousEnd};
 const product=spec(["itemId"],["itemsViewed","itemsAddedToCart","itemsPurchased","itemRevenue"]);
 const filter=(fieldName,value)=>({filter:{fieldName,stringFilter:{matchType:"EXACT",value}}});
 if(name==="ecommerce_funnel"){
  const steps=["view_item","add_to_cart","begin_checkout","purchase"].map(eventName=>({name:eventName,filterExpression:{funnelEventFilter:{eventName}}}));
  const r=await api({api:"analyticsdata",version:"v1alpha",method:"analyticsdata.properties.runFunnelReport",parameters:{property},body:{dateRanges:[range],funnel:{isOpenFunnel:false,steps},returnPropertyQuota:true}});
  return {range,tables:[table(r.funnelTable)],quota:r.propertyQuota};
 }
 const templates={
  compare_periods:[spec(),{...spec(),dateRanges:[prev]}],
  anomalies:[spec(),{...spec(),dateRanges:[prev]},spec(["date"])],
  tracking_health:[spec(["eventName"],["eventCount"]),spec(["transactionId"],["ecommercePurchases","purchaseRevenue"]),spec()],
  attribution_audit:[spec(["sessionSourceMedium","sessionDefaultChannelGroup"])],
  product_performance:[product],
  paid_products:[{...product,dimensionFilter:filter("sessionGoogleAdsCustomerId",String(a.ads_id))},
    {...spec([],["keyEvents:purchase","totalRevenue","advertiserAdCost","advertiserAdClicks"]),dimensionFilter:filter("googleAdsCustomerId",String(a.ads_id))}],
  batch_report:a.reports
 };
 const specs=templates[name];
 if(!Array.isArray(specs)||!specs.length||specs.length>5)throw Error("Expected 1–5 GA4 report bodies");
 const requests=specs.map(s=>({...s,property,dateRanges:s.dateRanges||[range],limit:String(Math.min(a.limit,10000)),offset:"0",returnPropertyQuota:true}));
 const batch=async requests=>(await api({api:"analyticsdata",version:"v1beta",method:"analyticsdata.properties.batchRunReports",parameters:{property},body:{requests}})).reports;
 const reports=await batch(requests);
 const tables=await Promise.all(reports.map(async (r,i)=>{
   const t=table(r);let pages=1;
   while(t.rows.length<t.total && t.rows.length<a.limit && pages++<100){
     const [next]=await batch([{...requests[i],offset:String(t.rows.length),limit:String(Math.min(10000,a.limit-t.rows.length))}]);
     const part=table(next);
     if(!part.rows.length)break;
     t.rows.push(...part.rows);
   }
   t.truncated=t.rows.length<t.total;return t;
 }));
 const out={range,tables,quota:reports.at(-1).propertyQuota};
 if(["compare_periods","anomalies"].includes(name)){
   out.previous=prev;
   const obj=t=>Object.fromEntries(t.columns.map((k,i)=>[k,t.rows[0]?.[i]??0]));
   out.changes=compare(obj(tables[0]),obj(tables[1]));
   if(name==="anomalies")out.flags=Object.entries(out.changes).filter(([,v])=>v.pct===null?v.current>0:Math.abs(v.pct)>=30).map(([k])=>k);
 }
 if(name==="tracking_health"){
   const events=new Set(tables[0].rows.map(r=>r[0]));
   out.missing=["view_item","add_to_cart","begin_checkout","purchase"].filter(e=>!events.has(e));
   out.possibleDuplicates=tables[1].rows.filter(([id,n])=>id!=="(not set)"&&n>1);
   out.unassigned=tables[1].rows.find(r=>r[0]==="(not set)");
   out.purchasesWithoutPositiveRevenue=tables[2].rows.some(r=>r[2]>0&&r[3]<=0);
 }
 if(name==="attribution_audit")out.review=tables[0].rows.filter(r=>/referral|liqpay|prom\.ua|direct|unassigned/i.test(r.slice(0,2).join(" ")));
 return out;
}
module.exports={ga4,compare};
