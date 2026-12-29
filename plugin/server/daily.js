"use strict";
const path = require("node:path");
const {spawn} = require("node:child_process");
function nextRun(now) {
  const next = new Date(now);
  next.setHours(13,0,0,0);
  if (next <= now) next.setDate(next.getDate()+1);
  return next;
}
function daily(name) {
  if (!require("./config").clientConfig(name,true)) throw Error("Choose an active client");
  let timer, child, stopped=false;
  function schedule() {
    if(stopped)return;
    const now=new Date(), next=nextRun(now);
    console.log("Next check",next.toString());
    timer=setTimeout(()=>{
      child=spawn(process.execPath,[path.join(__dirname,"monitor.js"),name,"--scheduled"],{stdio:"inherit"});
      child.once("close",code=>{
        child=null;
        if(code!==0)console.error("Monitor failed",code);
        schedule();
      });
    },next-now);
  }
  for(const signal of ["SIGINT","SIGTERM"])process.once(signal,()=>{
    stopped=true;clearTimeout(timer);child?.kill();
  });
  schedule();
}
if(require.main===module)daily(process.argv[2]);
module.exports={nextRun};
