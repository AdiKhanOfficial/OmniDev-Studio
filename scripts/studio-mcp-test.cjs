const assert = require('assert/strict'),
  os = require('os'),
  path = require('path'),
  fs = require('fs');
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-mcp-'));
process.chdir(temp);
const workspace = path.join(temp, 'demo');
fs.mkdirSync(workspace);
fs.writeFileSync(path.join(workspace, 'demo.txt'), 'original');
const ws = require('../src/main/workspace');
ws.setWorkspace(workspace);
const access = require('../src/main/studio-access'),
  server = require('../src/main/server'),
  settings = require('../src/main/settings');
const master = require('crypto').randomUUID();
settings.get = () => ({ mcpSecretToken: master, tunnelType: 'local' });
require('../src/main/projects').getActive = () => ({
  path: workspace,
  id: 'x',
  notes: 'private fixture',
});
const listener = server.app.listen(0, '127.0.0.1', async () => {
  try {
    const base = 'http://127.0.0.1:' + listener.address().port + '/mcp/';
    const url = access.issue('fixture', 7, 'readonly', base + master);
    const request = async (link, method, params = {}) => {
      const res = await fetch(link, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ method, id: 1, jsonrpc: '2.0', params }),
      });
      return { status: res.status, ...(await res.json()) };
    };
    const init = await request(url, 'initialize');
    assert(!JSON.stringify(init).includes('private fixture'));
    const schemas = await request(url, 'tools/list');
    assert.deepEqual(schemas.result.tools.map((t) => t.name).sort(), ['get_file_info', 'read_file']);
    const read = await request(url, 'tools/call', {
      name: 'read_file',
      arguments: { path: 'demo.txt' },
    });
    assert(JSON.stringify(read).includes('original'));
    const deny = await request(url, 'tools/call', {
      name: 'write_file',
      arguments: { path: 'demo.txt', content: 'bad' },
    });
    assert(deny.result?.isError || deny.error);
    assert.equal(fs.readFileSync(path.join(workspace, 'demo.txt'), 'utf8'), 'original');
    access.revoke(access.summary().clients[0].id);
    assert.equal((await request(url, 'ping')).status, 403);
    assert.equal((await request(base + master, 'ping')).status, 200);
    const triggers = require('../src/main/triggers');
    const job = triggers.add({
      name: 'Fixture',
      type: 'cron',
      tool: 'get_file_info',
      params: { path: 'demo.txt' },
      cron: '0 12 * * 1',
    });
    assert(triggers.intervalHandles[job.id]);
    triggers.remove(job.id);
    triggers.stop();
    console.log(
      'PASS MCP initialize, schema filter, read, denied write, key revocation, primary, cron',
    );
    listener.close();
    process.chdir(os.tmpdir());
    fs.rmSync(temp, { recursive: true, force: true });
    process.exit(0);
  } catch (e) {
    console.error(e.message, e.stack?.split('\n')[1]);
    process.exit(1);
  }
});
