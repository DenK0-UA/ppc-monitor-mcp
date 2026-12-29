"use strict";
const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),{execFileSync}=require("node:child_process");
const name=process.argv[2];
if(!require("./plugin/server/config").clientConfig(name,true))throw Error("Only active clients can be scheduled");
const home=os.homedir(),label="local.ppc-monitor."+name,plist=path.join(home,"Library/LaunchAgents",label+".plist");
const script=path.join(__dirname,"plugin/server/monitor.js");
fs.accessSync(script);
const node=process.execPath;
const runNow=!process.argv.includes("--schedule-only");
const config=require("./plugin/server/platform").configDir;
const settings={PPC_CONFIG_DIR:config,...(process.env.PPC_REPORTS_DIR?{PPC_REPORTS_DIR:process.env.PPC_REPORTS_DIR}:{})};
if(process.argv.includes("--preview")){
 console.log(JSON.stringify({platform:process.platform,label,hour:13,args:[node,script,name,"--scheduled"]}));
} else if(process.platform==="darwin") mac();
else if(process.platform==="linux") linux();
else if(process.platform==="win32") windows();
else throw Error("Unsupported scheduler");

function mac(){
fs.mkdirSync(path.dirname(plist),{recursive:true});
const domain="gui/"+process.getuid(),launch=(...args)=>execFileSync("/bin/launchctl",args,{stdio:"inherit"});

const data={Label:label,ProgramArguments:[node,script,name,"--scheduled"],EnvironmentVariables:{...settings,PATH:path.dirname(node)+":/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin",USER:os.userInfo().username,HOME:home},StartCalendarInterval:{Hour:13,Minute:0},ProcessType:"Background",Umask:63};
const xml=execFileSync("/usr/bin/plutil",["-convert","xml1","-o","-","--","-"],{input:JSON.stringify(data)});
const exists=fs.existsSync(plist);
if(exists){
 const old=JSON.parse(execFileSync("/usr/bin/plutil",["-convert","json","-o","-",plist]));
 if(old.Label!==label||old.ProgramArguments[1]!==script)throw Error("Unrelated launch agent");
 launch("bootout",domain+"/"+label);
}
fs.writeFileSync(plist,xml,{flag:exists?"w":"wx",mode:0o600});
launch("bootstrap",domain,plist);
if(runNow)launch("kickstart",domain+"/"+label);
}
function linux(){
 const units=path.join(process.env.XDG_CONFIG_HOME||path.join(home,".config"),"systemd","user");
 fs.mkdirSync(units,{recursive:true});
 function quote(value){
   if(/[\r\n]/.test(value))throw Error("Unsupported line break in path");
   return JSON.stringify(value.replaceAll("%","%%"));
 }
 const args=[node,script,name,"--scheduled"].map(v=>quote(v.replaceAll("$",()=> "$$"))).join(" ");
 const env=Object.entries(settings).map(([k,v])=>"Environment="+quote(k+"="+v)).join("\n");
 const unit="[Unit]\nDescription=PPC daily monitor\n[Service]\nType=oneshot\nUMask=0077\n"+env+"\nExecStart="+args+"\n";
 const timer="[Unit]\nDescription=PPC daily timer\n[Timer]\nOnCalendar=*-*-* 13:00:00\nPersistent=true\n[Install]\nWantedBy=timers.target\n";
 const ctl=(...args)=>execFileSync("systemctl",["--user",...args],{stdio:"inherit"});
 for(const [ext,text] of [["service",unit],["timer",timer]]){
   const file=path.join(units,label+"."+ext);
   if(fs.existsSync(file)&&!fs.readFileSync(file,"utf8").startsWith("[Unit]\nDescription=PPC daily "))throw Error("Unrelated systemd unit");
   fs.writeFileSync(file,text,{mode:0o600});
 }
 ctl("daemon-reload");
 ctl("enable","--now",label+".timer");
 if(runNow)ctl("start",label+".service");
}
function windows(){
 // Pass paths via process environment; task arguments never contain Google credentials.
 const command = `
 $ErrorActionPreference = 'Stop'
 $existing = Get-ScheduledTask -TaskName $env:PPC_LABEL -TaskPath '\\' -ErrorAction SilentlyContinue
 if ($existing -and $existing.Description -ne 'PPC Monitor MCP') { throw 'Unrelated task' }
 $arguments = '"' + $env:PPC_SCRIPT + '" ' + $env:PPC_SLUG + ' --scheduled'
 $action = New-ScheduledTaskAction -Execute $env:PPC_NODE -Argument $arguments
 $trigger = New-ScheduledTaskTrigger -Daily -At ([DateTime]::Today.AddHours(13))
 $options = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
 $principal = New-ScheduledTaskPrincipal -UserId ([System.Security.Principal.WindowsIdentity]::GetCurrent().Name) -LogonType Interactive
 Register-ScheduledTask -TaskName $env:PPC_LABEL -Description 'PPC Monitor MCP' -Action $action -Trigger $trigger -Principal $principal -Settings $options -Force | Out-Null
 if ($env:PPC_NOW -eq 'yes') { Start-ScheduledTask -TaskName $env:PPC_LABEL }
 `;
 execFileSync("powershell.exe",["-NoProfile","-NonInteractive","-EncodedCommand",Buffer.from(command,"utf16le").toString("base64")],
   {stdio:"inherit",env:{...process.env,PPC_NODE:node,PPC_SCRIPT:script,PPC_LABEL:label,PPC_SLUG:name,PPC_NOW:runNow?"yes":"no"}});
}
