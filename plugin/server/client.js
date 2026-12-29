"use strict";
const {spawn}=require("node:child_process"),path=require("node:path");
function client(service){
  if(!["analytics","merchant","ads"].includes(service))throw Error("service");
  const child=spawn(process.execPath,[path.join(__dirname,"platform.js"),service],{windowsHide:true,env:{...process.env,PPC_ALLOW_WRITES:"0"},stdio:["pipe","pipe","inherit"]});
  const pending=new Map();let seq=0,closed=false;
  function stop(){closed=true;for(const done of pending.values())done({error:{message:"MCP exited"}})}
  child.on("exit",stop);child.on("error",stop);child.stdin.on("error",stop);
  require("node:readline").createInterface({input:child.stdout}).on("line",line=>{
    const msg=JSON.parse(line);pending.get(msg.id)?.(msg);
  });
  function rpc(method,params){
    if(closed)throw Error("MCP closed");
    return new Promise((resolve,reject)=>{
      const id=++seq,timer=setTimeout(()=>done({error:{message:"MCP timeout"}}),320000);
      function done(r){clearTimeout(timer);pending.delete(id);r.error?reject(Error(r.error.message)):resolve(r.result)}
      pending.set(id,done);
      child.stdin.write(JSON.stringify({jsonrpc:"2.0",id,method,params})+"\n");
    });
  }
  const ready=rpc("initialize",{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"local-report",version:"1"}});
  return {close:()=>child.stdin.end(),async call(name,args){
    if(!/^(ga4_|gmc_|ppc_)/.test(name)&&!["search_search","list_products","list_product_statuses","list_data_sources","search_reports","get_account","get_property_details","list_google_ads_links","run_report","merchant_api_read"].includes(name))throw Error("Unsupported report");
    await ready;
    const r=await rpc("tools/call",{name,arguments:args});
    if(r.isError)throw Error(r.content[0].text.slice(0,500));
    return r.structuredContent??JSON.parse(r.content[0].text);
  }};
}
module.exports={client};
