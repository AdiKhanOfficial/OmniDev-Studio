'use strict';
const fs = require('fs'),
  path = require('path'),
  { safe } = require('./studio-access');
const ident = (s) => {
  if (!s || s.includes('\0')) throw Error('Missing identifier');
  return '\x60' + s.replaceAll('\x60', '\x60\x60') + '\x60';
};
async function mysqlArchive(d, backup) {
  const { spawn } = require('child_process'),
    { pipeline } = require('stream/promises'),
    crypto = require('crypto');
  if (!d.database || !/^[\w][\w.-]*$/.test(d.database)) throw Error('Select a named database');
  const key = crypto
    .createHash('sha256')
    .update(JSON.stringify([require('./studio-access').root(), d.host, d.port, d.database]))
    .digest('hex');
  const directory = path.resolve('.omnidev', 'mysql-backups', key);
  fs.mkdirSync(directory, { recursive: true });
  const args = ['--no-defaults', '--host=' + d.host, '--port=' + d.port, '--user=' + d.user];
  const run = async (restore, f) => {
    const proc = spawn(
      restore ? 'mysql' : 'mysqldump',
      [
        ...args,
        ...(restore
          ? ['--connect-timeout=8', '--binary-mode', '--local-infile=0']
          : ['--single-transaction', '--quick', '--hex-blob']),
        d.database,
      ],
      { env: { ...process.env, MYSQL_PWD: d.password || '' }, windowsHide: true },
    );
    let error = '';
    proc.stderr.on('data', (b) => (error = (error + b).slice(-600)));
    const status = new Promise((yes, no) => {
      proc.on('error', no);
      proc.on('close', (code) => (code ? no(Error(error || 'MySQL command failed')) : yes()));
    });
    if (restore) proc.stdout.resume();
    else proc.stdin.end();
    await Promise.all([
      status,
      restore
        ? pipeline(fs.createReadStream(f), proc.stdin)
        : pipeline(proc.stdout, fs.createWriteStream(f, { flags: 'wx', mode: 0o600 })),
    ]);
  };
  const name = Date.now() + '.sql',
    target = path.join(directory, name);
  if (backup && !/^\d+\.sql$/.test(backup)) throw Error('Enter a generated MySQL backup ID');
  const src = backup && path.join(directory, backup);
  if (src && !fs.existsSync(src)) throw Error('No backup with that ID for this database');
  await run(false, target + '.tmp');
  fs.renameSync(target + '.tmp', target);
  if (src) await run(true, src);
  return (src ? 'Restored. Pre-restore backup ID: ' : 'Backup ID: ') + name;
}
async function database(a) {
  const d = a.target,
    my = d.engine === 'mysql',
    q = a.sql?.trim().replace(/;$/, '');
  if (my && ['backup', 'restore'].includes(a.action)) {
    if (a.action === 'restore' && !a.backup) throw Error('Backup ID required');
    return mysqlArchive(d, a.backup);
  }
  const src = my ? null : safe(d.database_file);
  if (!my && (!fs.statSync(src).isFile() || fs.statSync(src).size > 64000000))
    throw Error('Choose a local SQLite file up to 64 MB.');
  let db, original;
  const idle = () => {
    if (['-wal', '-shm', '-journal'].some((s) => fs.existsSync(src + s)))
      throw Error('Close other connections and checkpoint SQLite first');
  };
  if (!my) {
    idle();
    original = fs.readFileSync(src);
    if (original.subarray(0, 15).toString() !== 'SQLite format 3') throw Error('Invalid SQLite file');
    if (a.action === 'backup') {
      const dest = safe(d.database_file + '.' + Date.now() + '.bak');
      fs.writeFileSync(dest, original, { flag: 'wx' });
      return path.basename(dest);
    }
    if (a.action === 'restore') {
      const b = safe(a.backup);
      if (!b.startsWith(src + '.') || !b.endsWith('.bak') || fs.statSync(b).size > 64000000)
        throw Error('Choose a matching backup');
      const SQL = await require('sql.js')();
      const data = fs.readFileSync(b),
        probe = new SQL.Database(Uint8Array.from(data));
      try {
        if (probe.exec('PRAGMA integrity_check')[0]?.values[0][0] !== 'ok')
          throw Error('Invalid backup');
      } finally {
        probe.close();
      }
      return replace(data);
    }
  }
  function replace(data) {
    idle();
    if (!fs.readFileSync(src).equals(original)) throw Error('Database changed. Reload it.');
    fs.writeFileSync(src + '.' + Date.now() + '.bak', original, { flag: 'wx' });
    const temp = src + '.' + require('crypto').randomUUID() + '.tmp';
    fs.writeFileSync(temp, data, { flag: 'wx' });
    fs.renameSync(temp, src);
    return 'Saved with backup';
  }
  try {
    if (my)
      db = await require('mysql2/promise').createConnection({
        host: d.host,
        port: d.port,
        user: d.user,
        password: d.password,
        database: d.database,
        connectTimeout: 7000,
        dateStrings: true,
        supportBigNumbers: true,
        bigNumberStrings: true,
      });
    else {
      const SQL = await require('sql.js')();
      db = new SQL.Database(Uint8Array.from(original));
      db.run('PRAGMA foreign_keys=ON');
    }
    const select = async (sql, params = []) => {
      if (my) return (await db.execute({ sql, timeout: 15000 }, params))[0];
      const stmt = db.prepare(sql),
        rows = [];
      try {
        stmt.bind(params);
        while (stmt.step() && rows.length < 5000) rows.push(stmt.getAsObject());
      } finally {
        stmt.free();
      }
      return rows;
    };
    if (a.action === 'query') {
      if (!/^select\s/i.test(q) || /;|\/\*|--|\b(into|load_file|sleep|benchmark|get_lock)\b/i.test(q))
        throw Error('Use one SELECT statement in read-only mode.');
      if (my) await db.query('START TRANSACTION READ ONLY');
      else db.run('PRAGMA query_only=ON');
      return { rows: await select('SELECT * FROM (' + q + ') AS studio_rows LIMIT 5000') };
    }
    const t = ident(a.table);
    const columns = my
      ? await select('SHOW COLUMNS FROM ' + t)
      : await select('PRAGMA table_info(' + t + ')');
    if (a.action === 'schema') return columns;
    if (a.action !== 'cell') throw Error('Unknown database operation');
    const keys = columns
      .filter((c) => (my ? c.Key === 'PRI' : c.pk))
      .map((c) => (my ? c.Field : c.name));
    if (
      keys.length !== 1 ||
      keys.includes(a.col) ||
      !columns.some((c) => (my ? c.Field : c.name) === a.col)
    )
      throw Error('Edit a non-key field in a single-primary-key table.');
    const key = keys[0],
      col = ident(a.col),
      v = a.row[a.col];
    if (a.row[key] == null || (typeof v === 'object' && v !== null))
      throw Error('Cannot edit this row');
    const sql =
      'UPDATE ' +
      t +
      ' SET ' +
      col +
      '=? WHERE ' +
      ident(key) +
      '=? AND ' +
      (my ? 'BINARY ' + col + ' <=> BINARY ?' : col + ' IS ?');
    const params = [a.value, a.row[key], v];
    if (my) {
      const [result] = await db.execute(sql, params);
      if (result.affectedRows !== 1) throw Error('Row changed. Reload first.');
    } else {
      db.run(sql, params);
      if (db.getRowsModified() !== 1) throw Error('Row changed. Reload first.');
      replace(db.export());
    }
    return 'Saved';
  } finally {
    if (db) my ? await db.end() : db.close();
  }
}
module.exports = database;
