"use strict";
if(require.main===module)require("./platform").configure();
const fs=require("node:fs"),path=require("node:path"),{dir}=require("./storage"),{client}=require("./client");
async function main(){
 const name=process.argv[2];
 const ids=require("./config").clientConfig(name, process.argv.includes("--scheduled"));
 if(!ids)return;
 const {property_id,account_id}=ids,folder=dir(name);
 const date=new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Kyiv"});
 const result={date,started:new Date().toISOString(),name,ids,errors:[]};
 const merchant=client("merchant"),analytics=client("analytics");
 async function fetchReport(key,c,tool,args,select=x=>x){
   try{result[key]=select(await c.call(tool,args))}
   catch(e){result.errors.push({tool,message:e.message.slice(0,300)})}
 }
 try{
   await Promise.all([
    (async()=>{
      await fetchReport("health",merchant,"gmc_health_check",{account_id});
      await fetchReport("changes",merchant,"gmc_product_changes",{account_id,save:true,preview:50,limit:50000});
      await fetchReport("catalog",merchant,"gmc_products",{account_id,preview:0,limit:50000});
    })(),
    (async()=>{
      await fetchReport("trend",analytics,"ga4_anomalies",{property_id},v=>({range:v.range,changes:v.changes,flags:v.flags}));
      await fetchReport("tracking",analytics,"ga4_tracking_health",{property_id},v=>({missing:v.missing,possibleDuplicates:v.possibleDuplicates.length,zeroRevenue:v.purchasesWithoutPositiveRevenue}));
      await fetchReport("shopping",analytics,"ga4_ads_reconciliation",{...idsForJoin(ids),limit:50000,preview:10},v=>({summary:v.summary,topSpend:v.rows,attribution:v.attribution}));
    })()
   ]);
 }finally{merchant.close();analytics.close()}
 result.finished=new Date().toISOString();
 if(result.health?.feeds.rows.some(r=>r.error||r.state==="FAILED"))result.errors.push({tool:"feeds",message:"File error"});
 for(const file of [date+".json","latest.json","latest.md"]){
  const tmp=path.join(folder,file+"."+process.pid);
  fs.writeFileSync(tmp,file.endsWith(".md")?require("./summary").summary(result):JSON.stringify(result,null,2),{mode:0o600,flag:"wx"});fs.renameSync(tmp,path.join(folder,file));
 }
 publish(result);
 console.log(JSON.stringify({date,errors:result.errors,count:result.catalog?.count,shopping:result.shopping?.summary}));
 if(result.errors.length)process.exitCode=1;
}
function idsForJoin({ads_id,property_id,account_id}){return {ads_id,property_id,account_id}}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1});

function publish(result){
 const {name,date}=result;
 if(!name||!/^[a-z0-9][a-z0-9_-]*$/.test(name)||!/^\d{4}-\d\d-\d\d$/.test(date))throw Error("Invalid report");
 const root=process.env.PPC_REPORTS_DIR||path.join(require("node:os").homedir(),"PPC-Reports");
 if(!path.isAbsolute(root))throw Error("Expected an absolute reports path");
 const project=path.join(root,name);
 fs.mkdirSync(project,{recursive:true,mode:0o700});
 if(fs.lstatSync(project).isSymbolicLink())throw Error("Unexpected client directory");
 const reports=path.join(project,"monitoring");
 if(!fs.statSync(project).isDirectory())throw Error("Client project unavailable");
 fs.mkdirSync(reports,{recursive:true,mode:0o700});
 if(fs.realpathSync(reports)!==path.join(fs.realpathSync(project),"monitoring"))throw Error("Unexpected report directory");
 for(const file of [date+".md","latest.md"]){
  const tmp=path.join(reports,"."+file+"."+require("node:crypto").randomUUID());
  fs.writeFileSync(tmp,require("./summary").summary(result),{mode:0o600,flag:"wx"});
  fs.renameSync(tmp,path.join(reports,file));
 }
}
module.exports={publish};
