"use strict";
const {history}=require("./storage");
async function pages(read,name,args,key,limit,size=250){
 const rows=[],seen=new Set();let token;
 do{
   const page=await read(name,{...args,page_size:Math.min(size,limit-rows.length),...(token?{page_token:token}:{})});
   rows.push(...(page[key]||[]));token=page.nextPageToken;
   if(token&&seen.has(token))throw Error("Repeated page token");
   seen.add(token);
 }while(token&&rows.length<limit&&seen.size<500);
 return {rows,truncated:!!token,nextPageToken:token};
}
function product(p,country){
 const source=p.productAttributes||{},ps=p.productStatus||{};
 const attr={...source,title:source.title||source.structuredTitle?.content,description:source.description||source.structuredDescription?.content};
 const dest=ps.destinationStatuses?.find(d=>d.reportingContext==="SHOPPING_ADS");
 const issues=(ps.itemLevelIssues||[]).filter(i=>(!i.reportingContext||i.reportingContext==="SHOPPING_ADS")&&(!i.applicableCountries?.length||i.applicableCountries.includes(country)));
 const status=dest?.disapprovedCountries?.includes(country)?"disapproved":dest?.pendingCountries?.includes(country)?"pending":dest?.approvedCountries?.includes(country)?(issues.some(i=>i.severity==="DEMOTED")?"limited":"approved"):"unknown";
 const missing=["title","description","brand","imageLink","googleProductCategory","gtins","link","price","availability"].filter(k=>!attr[k]||Array.isArray(attr[k])&&!attr[k].length);
 if(attr.identifierExists===false)for(const k of ["brand","gtins"])if(missing.includes(k))missing.splice(missing.indexOf(k),1);
 return {name:p.name,id:p.offerId,language:p.contentLanguage,label:p.feedLabel,title:attr.title,status,price:attr.price,availability:attr.availability,missing,issues:issues.map(i=>i.code).sort(),details:issues.map(i=>[i.description,i.detail,i.documentation])};
}
function counts(values){const m=new Map();for(const v of values)m.set(v,(m.get(v)||0)+1);return Object.fromEntries(m)}
async function gmc(name,a,read,api){
 const account_id=String(a.account_id),base={account_id};
 const fetchAll=(n,k,extra={},size)=>pages(read,n,{...base,...extra},k,a.limit,size);
 const report=query=>fetchAll("search_reports","results",{query},a.page_size);
 async function sources(){
  const data=await fetchAll("list_data_sources","dataSources");
  return {...data,rows:await Promise.all(data.rows.map(async s=>{
    const row={id:s.dataSourceId,name:s.displayName,input:s.input};
    if(!s.fileInput&&s.input!=="FILE")return {...row,upload:"not_file"};
    try{
     const u=await api({api:"merchantapi",version:"datasources_v1",method:"merchantapi.accounts.dataSources.fileUploads.get",parameters:{name:s.name+"/fileUploads/latest"}});
     return {...row,state:u.processingState,time:u.uploadTime,items:u.itemsTotal,issues:u.issues||[]};
    }catch(e){return {...row,error:e.message}}
  }))};
 }
 if(name==="data_sources_health")return sources();
 if(name==="health_check"){
  const [account,statuses,issues,feeds]=await Promise.all([read("get_account",base),fetchAll("list_product_statuses","aggregateProductStatuses"),fetchAll("list_account_issues","accountIssues",{language_code:"uk"}),sources()]);
  return {account:account.accountName,statuses,issues,feeds};
 }
 if(name==="report")return report(a.query);
 if(name==="price_competitiveness")return report("SELECT id, offer_id, title, price, benchmark_price, report_country_code FROM price_competitiveness_product_view WHERE report_country_code = '"+a.country+"'");
 const data=await fetchAll("list_products","products",{},a.page_size);
 const items=data.rows.map(p=>product(p,a.country));
 if(name==="product_changes"){
  if(data.truncated)throw Error("Incomplete catalog. Increase limit before comparing snapshots.");
  return history(account_id,items,a.save===true,a.days);
 }
 let rows=items;
 if(name==="zero_impressions"){
   const perf=await report("SELECT offer_id, impressions FROM product_performance_view WHERE date BETWEEN '"+a.start+"' AND '"+a.end+"' AND marketing_method = 'ADS'");
   if(perf.truncated)throw Error("Incomplete impressions report");
   const shown=new Set(perf.rows.filter(r=>+r.productPerformanceView.impressions>0).map(r=>r.productPerformanceView.offerId));
   rows=items.filter(p=>["approved","limited"].includes(p.status)&&!shown.has(p.id));
 }
 if(name==="disapproved_products")rows=items.filter(p=>p.status==="disapproved");
 if(name==="limited_products")rows=items.filter(p=>p.status==="limited");
 if(name==="feed_audit")rows=items.filter(p=>p.missing.length||p.issues.length);
 return {...data,rows,scanned:items.length,byStatus:counts(items.map(p=>p.status)),byIssue:counts(rows.flatMap(p=>p.issues)),byMissing:counts(rows.flatMap(p=>p.missing))};
}
module.exports={gmc,product,pages};
