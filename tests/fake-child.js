const readline = require('node:readline');
readline.createInterface({ input: process.stdin }).on('line', line => {
  const r = JSON.parse(line);
  if (r.id === undefined) return;
  let result;
  if (r.method === 'initialize') result = { protocolVersion: '2025-06-18', capabilities: { tools: {} }, serverInfo: { name: 'fixture', version: '1' } };
  if (r.method === 'tools/list') result = { tools: ['search_search', 'dependency_delete_everything'].map(name => ({ name, inputSchema: { type: 'object', properties: {} } })) };
  if (r.method === 'tools/call') result = { content: [{ type: 'text', text: 'fixture-read-result' }] };
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: r.id, result }) + '\n');
});
