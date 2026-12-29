"use strict";
const fs=require("node:fs"),path=require("node:path"),os=require("node:os"),crypto=require("node:crypto");
const root=process.env.PPC_DATA_DIR || (process.platform==="darwin"
 ? path.join(os.homedir(),"Library","Application Support","PPCMonitorMCP")
 : process.platform==="win32" ? path.join(process.env.LOCALAPPDATA || path.join(os.homedir(),"AppData","Local"),"PPCMonitorMCP")
 : path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(),".local","share"),"ppc-monitor-mcp"));
function dir(name){const p=path.join(root,name);fs.mkdirSync(p,{recursive:true,mode:0o700});return p}
function csv(rows){
 const keys=[...new Set(rows.flatMap(Object.keys))];
 function cell(v){
   let s=typeof v==="object"?JSON.stringify(v):String(v??"");
   if(typeof v==="string"&&/^\s*[=+@-]/.test(s))s="'"+s;
   return '"'+s.replaceAll('"','""')+'"';
 }
 const file=path.join(dir("exports"),crypto.randomUUID()+".csv");
 fs.writeFileSync(file,"\ufeff"+[keys,...rows.map(r=>keys.map(k=>r[k]))].map(r=>r.map(cell).join(",")).join("\r\n"),{flag:"wx",mode:0o600});
 return file;
}
function delta(old,now){
 const changes=[];
 for(const id of new Set([...Object.keys(old),...Object.keys(now)])){
   const before=old[id],after=now[id];
   if(JSON.stringify(before)!==JSON.stringify(after))changes.push({id,before,after,change:!after?"removed":!before?"added":"changed"});
 }
 return changes;
}
function history(account,items,save,days=1){
 if(!/^\d+$/.test(account))throw Error("Invalid account");
 const folder=dir("merchant-"+account), date=new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Kyiv"});
 const cutoff=new Date(Date.parse(date)-days*86400000).toISOString().slice(0,10);
 const prior=fs.readdirSync(folder).filter(f=>/^\d{4}-\d\d-\d\d.json$/.test(f)&&f.slice(0,10)<=cutoff).sort().at(-1);
 const now=Object.fromEntries(items.map(p=>[p.name,[p.status,p.price,p.availability,p.issues]]));
 const rows=prior?delta(JSON.parse(fs.readFileSync(path.join(folder,prior))),now):[];
 if(save){
  const tmp=path.join(folder,crypto.randomUUID());
  fs.writeFileSync(tmp,JSON.stringify(now),{flag:"wx",mode:0o600});fs.renameSync(tmp,path.join(folder,date+".json"));
 }
 return {date,baseline:prior?.slice(0,10)??null,saved:save,rows};
}
module.exports={csv,history,delta,dir};
