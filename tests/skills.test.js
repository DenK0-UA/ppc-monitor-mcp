"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {guide,topics,forms}=require("../plugin/server/playbook");
const {install}=require("../plugin/server/skill-links");
const {READ_TOOLS}=require("../plugin/server/gateway");
const {tools}=require("../plugin/server/reports");
const root=fs.mkdtempSync(path.join(os.tmpdir(),"ppc-guide-"));
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));
const services=["ads","analytics","merchant"];
const supported=new Set(services.flatMap(s=>[...READ_TOOLS[s],...tools(s).filter(t=>!t.name.endsWith("_diagnostics")).map(t=>t.name)]));
for(const service of services)test(service+" guide resolves every topic using only known reads",()=>{
  const g=guide(service);
  assert.equal(g.read({}).topics.length,15);
  for(const topic of topics){
    const result=g.read({topic});
    assert.equal(result.skill,fs.readFileSync(path.join(__dirname,"..","skills","ppc-"+topic,"SKILL.md"),"utf8"));
    for(const name of result.candidate_reads)assert(supported.has(name),name);
  }
  for(const template of forms)assert(g.read({template}).template);
  assert.deepEqual(g.read({topic:"client-memory"}).candidate_reads,[]);
  for(const bad of [{topic:"constructor"},{template:"../../.env"},{topic:["budget"]},{file:"clients.json"},{template:null}])
    assert.throws(()=>g.read(bad));
});
test("project links are optional, isolated, repeatable and conflict-safe",()=>{
  const project=fs.mkdtempSync(path.join(root,"project "));
  assert.throws(()=>install("codex",os.homedir()));
  assert.throws(()=>install("other",project));
  const conflict=path.join(project,".agents/skills/ppc-shopping");
  fs.mkdirSync(conflict,{recursive:true});
  assert.throws(()=>install("codex",project),/Preserving/);
  assert.deepEqual(fs.readdirSync(path.dirname(conflict)),["ppc-shopping"]);
  assert.equal(install("claude",project),15);
  assert.equal(install("claude",project),0);
  assert.equal(fs.realpathSync(path.join(project,".claude/skills/ppc-audit")),fs.realpathSync(path.join(__dirname,"../skills/ppc-audit")));
});
