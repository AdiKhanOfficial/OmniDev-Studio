'use strict';
// Track only regular file changes made by the built-in file tools.
const fs = require('fs'),
  path = require('path'),
  crypto = require('crypto');
const { root, safe, session } = require('./studio-access');
const folder = () => path.resolve('.omnidev', 'reviews');
function read() {
  const f = path.join(folder(), 'index.json');
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : [];
}
function persist(rows) {
  const f = path.join(folder(), 'index.json');
  fs.mkdirSync(folder(), { recursive: true });
  fs.writeFileSync(f + '.tmp', JSON.stringify(rows), { mode: 0o600 });
  fs.renameSync(f + '.tmp', f);
}
function inspect(file) {
  const f = safe(file);
  if (!fs.existsSync(f)) return { hash: null, bytes: null };
  const st = fs.statSync(f);
  if (!st.isFile() || st.nlink !== 1 || st.size > 8 * 1024 * 1024)
    throw Error('Not eligible for file review');
  const bytes = fs.readFileSync(f);
  return { bytes, hash: crypto.createHash('sha256').update(bytes).digest('hex') };
}
function capture(name, args) {
  const files = name === 'move_file' ? [args.from, args.to] : [args.to || args.path];
  return files
    .map((f) => {
      try {
        return { root: root(), file: path.relative(root(), safe(f)), before: inspect(f) };
      } catch {
        return null;
      }
    })
    .filter(Boolean);
}
const blob = (id) => {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw Error('Invalid change ID');
  return path.join(folder(), id + '.bin');
};
function finish(items, tool, client) {
  if (!items.length) return;
  const rows = read();
  fs.mkdirSync(folder(), { recursive: true });
  for (const it of items) {
    if (it.root !== root()) continue;
    const after = inspect(it.file);
    if (after.hash === it.before.hash) continue;
    const id = crypto.randomUUID();
    if (it.before.bytes) fs.writeFileSync(blob(id), it.before.bytes, { flag: 'wx', mode: 0o600 });
    rows.unshift({
      id,
      session,
      tool,
      client,
      root: root(),
      file: it.file,
      before: it.before.hash,
      after: after.hash,
      at: Date.now(),
    });
  }
  const old = rows.splice(300);
  persist(rows);
  for (const r of old) fs.rmSync(blob(r.id), { force: true });
}
function original(r) {
  if (r.before === null) return null;
  const data = fs.readFileSync(blob(r.id));
  if (crypto.createHash('sha256').update(data).digest('hex') !== r.before)
    throw Error('Backup checksum mismatch');
  return data;
}
function review(a) {
  const all = read(),
    rows = all.filter((r) => r.root === root());
  if (!a.action)
    return rows.map(({ before, after, ...r }) => ({
      ...r,
      kind: !before ? 'Created' : !after ? 'Deleted' : 'Modified',
    }));
  if (a.action === 'acceptAll') {
    let count = 0;
    for (const r of rows) {
      if (!r.accepted && !r.undone) { r.accepted = true; count++; }
    }
    persist(all);
    return count;
  }
  const row = rows.find((r) => r.id === a.id);
  if (!row) throw Error('Change no longer available');
  if (a.action === 'accept') {
    row.accepted = true;
    persist(all);
    return;
  }
  if (a.action === 'diff') {
    const redact = (b) => {
      if (!b) return '';
      if (b.length > 250000 || b.includes(0)) throw Error('Binary or large file');
      return b
        .toString()
        .replace(/^.*(?:password|token|secret|authorization|api[_-]?key).*$/gim, '[hidden]');
    };
    if (/(^|[\\/])\.env|\.pem$|\.key$/i.test(row.file)) throw Error('Sensitive file preview hidden');
    return (
      require('diff').createPatch(
        row.file,
        redact(original(row)),
        redact(inspect(row.file).bytes),
        'Before',
        'Current',
        { maxEditLength: 3000 },
      ) || 'Diff too large'
    );
  }
  if (!['undo', 'session'].includes(a.action)) throw Error('Invalid review action');
  const selected = (a.action === 'undo' ? [row] : rows.filter((r) => r.session === row.session)).filter(
    (r) => !r.accepted && !r.undone,
  );
  const plan = new Map();
  for (const r of selected) {
    const prev = plan.get(r.file);
    if ((prev ? prev.before : inspect(r.file).hash) !== r.after)
      throw Error('File changed since this edit. Review ' + r.file + ' individually.');
    plan.set(r.file, r);
  }
  const writes = [...plan.values()].map((r) => ({
    f: safe(r.file),
    data: original(r),
    current: inspect(r.file).bytes,
  }));
  function apply(f, data) {
    if (data === null) fs.rmSync(f, { force: true });
    else {
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, data);
    }
  }
  const done = [];
  try {
    for (const w of writes) {
      done.push(w);
      apply(w.f, w.data);
    }
    for (const r of selected) r.undone = true;
    persist(all);
  } catch (e) {
    for (const w of done.reverse()) apply(w.f, w.current);
    throw e;
  }
  return writes.length;
}
module.exports = { capture, finish, review };
