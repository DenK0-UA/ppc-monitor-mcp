"use strict";
const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),{execFileSync}=require("node:child_process");
const name=process.argv[2];
if(!require("./plugin/server/config").clientConfig(name,true))throw Error("Only active clients can be scheduled");
const home=os.homedir(),label="local.ppc-monitor."+name,plist=path.join(home,"Library/LaunchAgents",label+".plist");
const script=path.join(__dirname,"plugin/server/monitor.js");
fs.accessSync(script);
const domain="gui/"+process.getuid(),launch=(...args)=>execFileSync("/bin/launchctl",args,{stdio:"inherit"});
const node=process.execPath;
const data={Label:label,ProgramArguments:[node,script,name,"--scheduled"],EnvironmentVariables:{...(process.env.PPC_REPORTS_DIR?{PPC_REPORTS_DIR:process.env.PPC_REPORTS_DIR}:{}),PATH:path.dirname(node)+":/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin",USER:os.userInfo().username,HOME:home},StartCalendarInterval:{Hour:13,Minute:0},ProcessType:"Background",Umask:63};
const xml=execFileSync("/usr/bin/plutil",["-convert","xml1","-o","-","--","-"],{input:JSON.stringify(data)});
const exists=fs.existsSync(plist);
if(exists){
 const old=JSON.parse(execFileSync("/usr/bin/plutil",["-convert","json","-o","-",plist]));
 if(old.Label!==label||old.ProgramArguments[1]!==script)throw Error("Unrelated launch agent");
 launch("bootout",domain+"/"+label);
}
fs.writeFileSync(plist,xml,{flag:exists?"w":"wx",mode:0o600});
launch("bootstrap",domain,plist);
if(!process.argv.includes("--schedule-only"))launch("kickstart",domain+"/"+label);
