// Fake transport: incapable of reaching Google. Exercise the real MCP approval protocol.
const { start } = require('../plugin/server/gateway');
const path = require('node:path');
let sent = 0;
start(process.argv[2] || 'ads', process.execPath, [path.join(__dirname, 'fake-child.js')], {
  catalog: { request: async spec => ({ api: 'googleads', version: 'fixture', method: 'fixture.mutate', http_method: 'POST',
    url: 'https://googleads.googleapis.com/fixture/customers/123:mutate', body: spec.body, read_only: false }) },
  transport: { context: () => ({ account: 'fixture' }), send: async () => ({ ok: true, http_status: 200, data: { sent: ++sent } }) },
  audit: () => {},
  confirmationTimeoutMs: 300,
});
