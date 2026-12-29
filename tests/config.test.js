const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path"), os = require("node:os");
test("scheduled collection requires active status and a known slug", t => {
  const old = process.env.PPC_CONFIG_DIR;
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "ppc-config-"));
  process.env.PPC_CONFIG_DIR = home;
  t.after(() => { if(old===undefined)delete process.env.PPC_CONFIG_DIR;else process.env.PPC_CONFIG_DIR=old; fs.rmSync(home, {recursive:true}); });
  const {clientConfig,configDir} = require("../plugin/server/config");
  fs.mkdirSync(configDir, {recursive:true});
  const ids = {ads_id:"1",property_id:"2",account_id:"3"};
  for (const status of ["active","archived","one-time"]) {
    fs.writeFileSync(path.join(configDir,"clients.json"),JSON.stringify({demo:{...ids,status}}));
    assert.deepEqual(clientConfig("demo",true),status==="active"?ids:null);
    if(status==="archived") assert.throws(()=>clientConfig("demo"));
    else assert.deepEqual(clientConfig("demo"),ids);
  }
  assert.throws(()=>clientConfig("../demo"));
  assert.throws(()=>clientConfig("unknown"));
});
