'use strict';
const fs = require('fs'),
  path = require('path'),
  crypto = require('crypto');
const workspace = require('./workspace');
const { AsyncLocalStorage } = require('async_hooks');
const context = new AsyncLocalStorage();
const session = crypto.randomUUID();
const digest = (s) => crypto.createHash('sha256').update(s).digest('hex');
const root = () => path.resolve(workspace.getWorkspace());
const dbFile = () => path.resolve('.omnidev', 'studio-access.json');
const streams = new Map();
let data;
function load() {
  if (!data)
    data = fs.existsSync(dbFile())
      ? JSON.parse(fs.readFileSync(dbFile(), 'utf8'))
      : { clients: [], projects: [], events: [], paused: false };
  return data;
}
function save() {
  fs.mkdirSync(path.dirname(dbFile()), { recursive: true });
  fs.writeFileSync(dbFile() + '.tmp', JSON.stringify(load()), { mode: 0o600 });
  fs.renameSync(dbFile() + '.tmp', dbFile());
}
function policy() {
  return (
    load().projects.find((p) => p.root === root()) || {
      root: root(),
      mode: 'normal',
      protected: [],
      auto: false,
    }
  );
}
function configure({ mode, protected: items, auto }) {
  if (!['normal', 'readonly', 'blocked'].includes(mode)) throw Error('Invalid mode');
  const p = {
    root: root(),
    mode,
    auto: !!auto,
    protected: items
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => path.relative(root(), safe(x)).split(path.sep).join('/').toLowerCase())
      .map((x) => {
        if (!x) throw Error('Use blocked mode for the whole workspace');
        return x;
      }),
  };
  load().projects = load()
    .projects.filter((x) => x.root !== root())
    .concat(p);
  save();
}
function event(kind, client, tool, info = {}) {
  const events = load().events;
  events.unshift({ session, at: Date.now(), root: root(), kind, client, tool, ...info });
  events.length = Math.min(events.length, 1000);
  save();
}
function valid(c) {
  return c && c.root === root() && c.expires > Date.now() && load().clients.includes(c);
}
function identify(req, token, master) {
  if (typeof token !== 'string' || !token || !master) return false;
  if (token === master) req.studioClient = { name: 'Primary', id: 'primary' };
  else {
    const c = load().clients.find((x) => x.hash === digest(token));
    if (!valid(c)) return false;
    req.studioClient = c;
  }
  req.studioToken = token;
  return true;
}
function issue(name, days, mode, url) {
  if (!url || !name.trim()) throw Error('Connect MCP and enter a client name first');
  if (!/\/mcp\/[^/]+$/.test(url)) throw Error('Invalid MCP endpoint');
  const token = crypto.randomBytes(32).toString('hex');
  const client = {
    name: name.trim().slice(0, 60),
    root: root(),
    hash: digest(token),
    id: crypto.randomUUID(),
    mode: mode === 'normal' ? 'normal' : 'readonly',
    expires: Date.now() + Math.max(1, Math.min(365, Number(days) || 1)) * 86400000,
  };
  load().clients.push(client);
  event('issued', client.name, 'Access granted');
  return url.replace(/\/mcp\/[^/]+$/, '/mcp/' + token);
}
function revoke(id) {
  load().clients = load().clients.filter((c) => c.id !== id || c.root !== root());
  for (const [res, c] of streams) if (c.id === id) res.end();
  save();
}
function stream(req, res) {
  const c = req.studioClient;
  streams.set(res, c);
  const timer = setInterval(() => {
    if (c.id !== 'primary' && !valid(c)) res.end();
  }, 15000);
  res.once('close', () => {
    clearInterval(timer);
    streams.delete(res);
  });
}
function summary() {
  const events = load().events.filter((e) => e.root === root());
  return {
    session,
    events,
    policy: policy(),
    paused: load().paused,
    clients: load()
      .clients.filter((c) => c.root === root())
      .map(({ name, id, mode, expires, requests, last }) => ({
        name,
        id,
        mode,
        expires,
        requests,
        last,
        online: [...streams.values()].some((c) => c.id === id),
      })),
  };
}
function safe(rel, base = root()) {
  if (typeof rel !== 'string' || rel.includes('\0')) throw Error('Invalid path');
  const file = path.resolve(base, rel),
    local = path.relative(base, file);
  if (path.isAbsolute(local) || local === '..' || local.startsWith('..' + path.sep))
    throw Error('Outside workspace');
  let current = base;
  for (const part of local.split(path.sep).filter(Boolean)) {
    if (/^(?:\.git|\.omnidev|\.omnidev_.*)$/i.test(part) || /[:]|[. ]$/.test(part))
      throw Error('Reserved path');
    current = path.join(current, part);
    try {
      if (fs.lstatSync(current).isSymbolicLink()) throw Error('Links are excluded');
    } catch (e) {
      if (e.code !== 'ENOENT') throw e;
    }
  }
  return file;
}
const mutators = new Set([
  'write_file',
  'edit_file_multi',
  'edit_file_replace',
  'move_file',
  'copy_file',
  'delete_file',
]);
function allowed(client, name) {
  const p = policy();
  if (load().paused || p.mode === 'blocked' || (client && client.id !== 'primary' && !valid(client)))
    return false;
  if (
    client?.mode === 'readonly' ||
    p.mode === 'readonly' ||
    (p.protected.length && !mutators.has(name))
  )
    return ['read_file', 'get_file_info'].includes(name);
  return true;
}
function guard(name, args) {
  const client = context.getStore()?.client;
  if (!allowed(client, name)) throw Error('Blocked by Studio access policy');
  const p = policy();
  if (client?.mode === 'readonly' || p.mode === 'readonly' || p.protected.length) {
    for (const rel of ['move_file', 'copy_file'].includes(name) ? [args.from, args.to] : [args.path]) {
      const full = safe(rel),
        key = path.relative(root(), full).replace(/\\/g, '/').toLowerCase();
      if (
        !key ||
        p.protected.some((k) => key === k || key.startsWith(k + '/') || k.startsWith(key + '/')) ||
        /(^|\/)(\.env($|\.)|[^/]+\.(pem|key)$)/i.test(key)
      )
        throw Error('Protected path');
      if (fs.existsSync(full) && (!fs.statSync(full).isFile() || fs.statSync(full).nlink > 1))
        throw Error('Only regular files allowed');
    }
  }
}
const checkpoints = new Set();
function before(name, args) {
  guard(name, args);
  if (!mutators.has(name)) return [];
  if (policy().auto && !checkpoints.has(root())) {
    const cp = require('./checkpoints').create('AI session ' + session.slice(0, 8));
    checkpoints.add(root());
    event('checkpoint', context.getStore()?.client.name || 'Studio', name, { cp: cp.id });
  }
  return require('./studio-review').capture(name, args);
}
async function execute(req, name, args, run) {
  const client = req.studioClient,
    start = Date.now(),
    base = root();
  client.last = start;
  client.requests = (client.requests || 0) + 1;
  const file =
    mutators.has(name) || name === 'read_file' ? String(args.path || args.to || '').slice(0, 500) : '';
  let success = false;
  try {
    guard(name, args);
    const result = await context.run({ client }, run);
    success = result?.approved !== false;
    return result;
  } finally {
    event('call', client.name, name, { root: base, file, success, ms: Date.now() - start });
  }
}
function after(items, name) {
  if (items?.length)
    try {
      require('./studio-review').finish(items, name, context.getStore()?.client.name || 'Studio');
    } catch (e) {
      console.warn('Review unavailable:', e.message);
    }
}
module.exports = {
  after,
  safe,
  root,
  summary,
  configure,
  identify,
  issue,
  revoke,
  stream,
  allowed,
  execute,
  guard,
  before,
  session,
  clearEvents() {
    const r = root();
    load().events = load().events.filter(e => e.root !== r);
    save();
  },
  pause(value) {
    load().paused = !!value;
    save();
  },
  record(req) {
    event('connect', req.studioClient.name, 'Connected');
  },
};
