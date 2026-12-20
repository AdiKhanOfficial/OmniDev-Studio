const assert = require('node:assert/strict'),
  fs = require('fs'),
  path = require('path'),
  os = require('os');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-test-')),
  dir = path.join(tmp, 'project');
fs.mkdirSync(dir);
process.chdir(tmp);
const ws = require('../src/main/workspace');
ws.setWorkspace(dir);
const a = require('../src/main/studio-access'),
  w = require('../src/main/workbench'),
  db = require('../src/main/studio-db'),
  { review } = require('../src/main/studio-review');
async function test() {
  const f = 'demo.js',
    p = path.join(dir, f);
  assert.throws(() => a.safe('../escape'));
  w.files({ action: 'new', path: f });
  w.files({ action: 'write', path: f, original: '', value: 'one' });
  const change = (s) => {
    const items = a.before('write_file', { path: f });
    fs.writeFileSync(p, s);
    a.after(items, 'write_file');
  };
  change('two');
  change('three');
  assert.equal(review({}).length, 2);
  const id = review({})[0].id;
  assert.match(review({ action: 'diff', id }), /\+three/);
  fs.writeFileSync(p, 'manual');
  assert.throws(() => review({ action: 'session', id }));
  fs.writeFileSync(p, 'three');
  review({ action: 'session', id });
  assert.equal(fs.readFileSync(p, 'utf8'), 'one');
  const b = w.changes({})[0];
  assert.match(w.changes({ id: b.id }), /\+one/);
  w.files({ action: 'zip', path: f, to: 'demo.zip' });
  w.files({ action: 'extract', path: 'demo.zip', to: 'result' });
  assert.equal(fs.readFileSync(path.join(dir, 'result', f), 'utf8'), 'one');
  console.log('PASS file operations, ZIP, diff, undo, conflicts');
  let req = {};
  const token = a.issue('test', 1, 'readonly', 'http://localhost/mcp/master').split('/').pop();
  assert(a.identify(req, token, 'master'));
  assert(!a.allowed(req.studioClient, 'write_file'));
  await a.execute(req, 'read_file', { path: f }, async () => {
    a.guard('read_file', { path: f });
    assert.throws(() => a.guard('write_file', { path: f }));
  });
  a.revoke(req.studioClient.id);
  assert(!a.identify({}, token, 'master'));
  a.pause(true);
  assert.throws(() => a.guard('read_file', { path: f }));
  a.pause(false);
  a.configure({ mode: 'normal', protected: ['demo.js'], auto: false });
  assert.throws(() => a.guard('write_file', { path: f }));
  console.log('PASS client access, revocation, pause, protected paths');
  const SQL = await require('sql.js')(),
    conn = new SQL.Database();
  conn.run("CREATE TABLE t (id INTEGER PRIMARY KEY, v TEXT); INSERT INTO t VALUES (1,'one')");
  fs.writeFileSync(path.join(dir, 'test.db'), conn.export());
  conn.close();
  const target = { engine: 'sqlite', database_file: 'test.db' },
    sql = 'SELECT * FROM t',
    query = () => db({ action: 'query', target, sql });
  assert.equal((await query()).rows[0].v, 'one');
  await assert.rejects(db({ target, action: 'query', sql: 'DELETE FROM t' }));
  const backup = await db({ target, action: 'backup' });
  await db({ target, action: 'cell', table: 't', row: { id: 1, v: 'one' }, col: 'v', value: 'two' });
  assert.equal((await query()).rows[0].v, 'two');
  await db({ target, action: 'restore', backup });
  assert.equal((await query()).rows[0].v, 'one');
  console.log('PASS SQLite query, write guard, cell edit, backup, restore');
  require('child_process').execFileSync('git', ['init', '-q'], { cwd: dir });
  const st = await w.source({ action: 'status' });
  assert(st.status.includes('?? demo.js'));
  await w.source({ action: 'stage', path: f });
  assert.match(await w.source({ action: 'diff', path: f }), /\+one/);
  console.log('PASS Git status, stage and diff');
}
test()
  .then(() => {
    process.chdir(os.tmpdir());
    fs.rmSync(tmp, { recursive: true, force: true });
    process.exit(0);
  })
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
