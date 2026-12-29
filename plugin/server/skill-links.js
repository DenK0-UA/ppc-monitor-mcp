"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const {topics} = require("./playbook");

function install(host, project) {
  const folder = {codex:".agents",claude:".claude"}[host];
  if (!["codex","claude"].includes(host) || !project || !path.isAbsolute(project))
    throw Error("Use --skills codex|claude /absolute/path/to/private-project");
  const workspace = fs.realpathSync(project);
  const repo = fs.realpathSync(path.resolve(__dirname,"../.."));
  if (!fs.statSync(workspace).isDirectory() || [fs.realpathSync(os.homedir()),path.parse(workspace).root,repo].includes(workspace))
    throw Error("Choose a separate project folder, not a user home, root or this checkout");
  const target = path.join(workspace,folder,"skills");
  for(const dir of [path.dirname(target),target]){
    if(fs.existsSync(dir)&&fs.lstatSync(dir).isSymbolicLink())throw Error("Refusing redirected skill folder");
  }
  const links=topics.map(topic=>{
    const name="ppc-"+topic;
    const src=path.join(repo,"skills",name), dest=path.join(target,name);
    if(!fs.statSync(path.join(src,"SKILL.md")).isFile())throw Error("Missing "+name);
    const existing=fs.lstatSync(dest,{throwIfNoEntry:false});
    if(existing && (!existing.isSymbolicLink()||fs.realpathSync(dest)!==fs.realpathSync(src)))
      throw Error("Preserving existing project skill: "+name);
    return {src,dest,existing};
  });
  fs.mkdirSync(target,{recursive:true,mode:0o700});
  const created=[];
  try{
    for(const {src,dest,existing} of links){
      if(existing)continue;
      fs.symlinkSync(src,dest,process.platform==="win32"?"junction":"dir");
      created.push(dest);
    }
  }catch(error){
    for(const dest of created.reverse())if(fs.lstatSync(dest).isSymbolicLink())fs.unlinkSync(dest);
    throw error;
  }
  return created.length;
}
module.exports={install};
