"use strict";
const {setTimeout: sleep}=require("node:timers/promises");
class Reads {
  cache=new Map(); flights=new Map(); queue=[]; active=0;
  stats={requests:0,hits:0,retries:0,errors:0,ms:0};
  async run(key,ttl,fn,fresh=false){
    const old=this.cache.get(key);
    if(!fresh && old?.until>Date.now()){this.stats.hits++;return old.value}
    if(this.flights.has(key))return this.flights.get(key);
    const task=this.execute(fn).then(value=>{
      if(ttl && !value?.isError && value?.ok!==false && JSON.stringify(value).length<4000000){
        if(this.cache.size>=24)this.cache.delete(this.cache.keys().next().value);
        this.cache.set(key,{value,until:Date.now()+ttl});
      }
      return value;
    }).finally(()=>this.flights.delete(key));
    this.flights.set(key,task);return task;
  }
  async execute(fn){
    if(this.active>=3)await new Promise(resolve=>this.queue.push(resolve));else this.active++;
    const t=Date.now();
    try{
      for(let i=0;;i++){
        this.stats.requests++;
        const r=await fn();
        const status=r.http_status??(r.isError?Number(r.content?.[0]?.text?.match(/\b(429|5\d\d)\b/)?.[1]):0);
        if(i>=2 || !(status===429 || status>=500 && status<600)){
          if(r.isError||r.ok===false)this.stats.errors++;
          return r;
        }
        this.stats.retries++;
        await sleep(500*2**i+Math.random()*300);
      }
    }catch(e){this.stats.errors++;throw e}
    finally{this.stats.ms+=Date.now()-t;if(this.queue.length)this.queue.shift()();else this.active--}
  }
}
module.exports={Reads};
