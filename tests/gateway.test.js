const test = require('node:test'), assert = require('node:assert/strict');
const { spawn } = require('node:child_process'), path = require('node:path'), readline = require('node:readline');
test('MCP preserves known reads and denies dependency write bypasses and fake consent', async () => {
  const child = spawn(process.execPath, [path.join(__dirname, '../plugin/server/gateway.js'), 'ads', process.execPath, path.join(__dirname, 'fake-child.js')]);
  const pending = new Map(); let sequence = 0;
  const lines = readline.createInterface({ input: child.stdout });
  lines.on('line', line => { const r = JSON.parse(line); const p = pending.get(r.id); if (p) { clearTimeout(p.timer); pending.delete(r.id); p.resolve(r); } });
  const rpc = (method, params) => new Promise((resolve, reject) => {
    const id = ++sequence, timer = setTimeout(() => reject(new Error('MCP timeout')), 4000);
    pending.set(id, { resolve, timer }); child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
  });
  try {
    const init = await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: { elicitation: {} } });
    assert.equal(init.result.serverInfo.version, '0.6.0');
    const list = await rpc('tools/list', {}), names = list.result.tools.map(t => t.name);
    assert(names.includes("ppc_ads_guide"));
    const guidance = await rpc("tools/call",{name:"ppc_ads_guide",arguments:{topic:"budget",template:"change-history"}});
    const guide = JSON.parse(guidance.result.content[0].text);
    assert.deepEqual(guide.candidate_reads,["search_search"]);
    assert(guide.template.length>100);
    const bad=await rpc("tools/call",{name:"ppc_ads_guide",arguments:{topic:"../../clients.json"}});
    assert.equal(bad.result.isError,true);
    assert(names.includes('search_search')); assert(names.includes('ads_apply_change'));
    assert(!names.includes('dependency_delete_everything'));
    assert.equal(list.result.tools.find(t => t.name === 'ads_apply_change').annotations.readOnlyHint, false);
    assert.equal((await rpc('tools/call', { name: 'search_search', arguments: {} })).result.content[0].text, 'fixture-read-result');
    assert.equal((await rpc('tools/call', { name: 'dependency_delete_everything', arguments: {} })).result.isError, true);
    assert.equal((await rpc('tools/call', { name: 'ads_apply_change', arguments: { plan_id: 'fake', confirmed: true } })).result.isError, true);
    assert.equal((await rpc('tools/call', { name: 'ads_apply_change', arguments: { plan_id: 'fake' } })).result.isError, true);
  } finally { child.kill(); lines.close(); for (const p of pending.values()) clearTimeout(p.timer); }
});

test('real MCP form: no commit before human response, decline blocks, accept commits once', async () => {
  const child = spawn(process.execPath, [path.join(__dirname, 'fixture-gateway.js')]);
  const pending = new Map(); let sequence = 0, approval;
  const lines = readline.createInterface({ input: child.stdout });
  let notify;
  const nextApproval = () => new Promise(resolve => { notify = resolve; });
  const send = r => child.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...r }) + '\n');
  lines.on('line', line => {
    const r = JSON.parse(line);
    if (r.method === 'elicitation/create') { approval = r; notify(r); return; }
    const p = pending.get(r.id); if (p) { clearTimeout(p.timer); pending.delete(r.id); p.resolve(r); }
  });
  const rpc = (method, params) => new Promise((resolve, reject) => {
    const id = ++sequence, timer = setTimeout(() => reject(new Error('MCP timeout')), 4000);
    pending.set(id, { resolve, timer }); send({ id, method, params });
  });
  const tool = async (name, args) => {
    const r = await rpc('tools/call', { name: 'ads_' + name, arguments: args });
    return r.result.isError ? r.result : JSON.parse(r.result.content[0].text);
  };
  try {
    await rpc('initialize', { protocolVersion: '2025-11-25', capabilities: { elicitation: { form: {} } } });
    for (const accept of [false, true]) {
      const plan = await tool('prepare_change', { summary: 'Fixture only', requests: [{ api: 'googleads', version: 'fixture', method: 'fixture.mutate', body: { exactValue: 42 } }] });
      const waiting = nextApproval(); const applying = tool('apply_change', { plan_id: plan.id });
      await waiting;
      assert.equal(approval.params.mode, 'form'); assert(approval.params.message.includes('Fixture only')); assert.deepEqual(approval.params.requestedSchema.properties, {}); assert(!approval.params.message.includes('exactValue')); assert(!approval.params.message.includes('sha256'));
      assert.equal((await tool('change_status', { plan_id: plan.id })).state, 'awaiting_confirmation');
      // A response to any other ID must not grant permission.
      send({ id: 'forged-approval', result: { action: 'accept', content: { approve: true } } });
      assert.equal((await tool('change_status', { plan_id: plan.id })).state, 'awaiting_confirmation');
      send({ id: approval.id, result: accept ? { action: 'accept' } : { action: 'decline' } });
      const result = await applying;
      assert.equal(result.state, accept ? 'completed' : 'declined');
      if (accept) assert.equal(result.results[0].data.sent, 1);
      assert.equal((await tool('apply_change', { plan_id: plan.id })).isError, true);
    }
  } finally { child.kill(); lines.close(); for (const p of pending.values()) clearTimeout(p.timer); }
});
