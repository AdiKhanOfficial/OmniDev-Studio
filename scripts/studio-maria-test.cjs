const fs = require('fs'),
  os = require('os'),
  path = require('path'),
  cp = require('child_process'),
  net = require('net'),
  assert = require('assert/strict');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-maria-')),
  data = path.join(base, 'data');
const mysql = require('mysql2/promise'),
  password = require('crypto').randomBytes(14).toString('hex');
process.chdir(base);
const database = require('../src/main/studio-db');
require('../src/main/workspace').setWorkspace(base);
async function test() {
  const listener = net.createServer();
  await new Promise((r) => listener.listen(0, '127.0.0.1', r));
  const port = listener.address().port;
  await new Promise((r) => listener.close(r));
  const init = cp.spawnSync(
    'mysql_install_db.exe',
    ['--datadir=' + data, '--password=' + password, '--port=' + port],
    { windowsHide: true, timeout: 40000 },
  );
  if (init.status !== 0)
    throw Error(
      'MariaDB temporary initialization failed: ' +
        String(init.stderr).replaceAll(password, '***').slice(-280),
    );
  const proc = cp.spawn(
    'mysqld.exe',
    ['--no-defaults', '--datadir=' + data, '--port=' + port, '--bind-address=127.0.0.1', '--console'],
    { windowsHide: true },
  );
  let log = '';
  proc.stderr.on('data', (d) => (log += d));
  proc.stdout.resume();
  const options = { host: '127.0.0.1', port, user: 'root', password, connectTimeout: 800 };
  let conn;
  try {
    for (let i = 0; i < 50; i++) {
      await new Promise((r) => setTimeout(r, 240));
      if (proc.exitCode !== null) break;
      try {
        conn = await mysql.createConnection(options);
        break;
      } catch {}
    }
    if (!conn) throw Error('Temporary MariaDB not ready ' + log.slice(-240));
    const [info] = await conn.query('SELECT @@datadir AS dir');
    assert.equal(path.resolve(info[0].dir).toLowerCase(), path.resolve(data).toLowerCase());
    await conn.query('CREATE DATABASE studio_test');
    await conn.query('CREATE TABLE studio_test.items(id INT PRIMARY KEY,name VARCHAR(50))');
    await conn.query("INSERT INTO studio_test.items VALUES(1,'one')");
    const target = { ...options, database: 'studio_test', engine: 'mysql' },
      table = 'items',
      query = async () =>
        (await database({ action: 'query', target, sql: 'SELECT * FROM items' })).rows[0];
    const row = await query();
    assert.equal(row.name, 'one');
    const result = await database({ action: 'backup', target });
    await database({ action: 'cell', target, table, row, col: 'name', value: 'two' });
    assert.equal((await query()).name, 'two');
    await database({ action: 'restore', target, backup: result.split(': ')[1] });
    assert.equal((await query()).name, 'one');
    console.log('PASS isolated MariaDB query, cell edit, backup and restore');
  } finally {
    if (conn) {
      try {
        await conn.query('SHUTDOWN');
      } catch {}
      await conn.end().catch(() => {});
    }
    for (let i = 0; i < 25 && proc.exitCode === null; i++) await new Promise((r) => setTimeout(r, 200));
    if (proc.exitCode === null) proc.kill();
  }
}
test()
  .then(() => {
    process.chdir(os.tmpdir());
    fs.rmSync(base, { recursive: true, force: true, maxRetries: 4 });
    process.exit(0);
  })
  .catch((e) => {
    console.error(e.message.replaceAll(password, '***'));
    process.exit(1);
  });
