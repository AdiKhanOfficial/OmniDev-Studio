'use strict';
const fs = require('fs'),
  path = require('path'),
  os = require('os'),
  cp = require('child_process');
const access = require('./studio-access'),
  { safe, root } = access;
const backups = require('./backups'),
  workspace = require('./workspace');
const shells = new Map();
const relative = (f) => path.relative(root(), f).split(path.sep).join('/');
const file = (f) => {
  const t = safe(f);
  if (t === root()) throw Error('Select a file or folder');
  return t;
};
function missing(f) {
  if (fs.existsSync(f)) throw Error('Destination already exists');
  return f;
}
function text(f, max = 1024 * 1024) {
  if (!fs.statSync(f).isFile() || fs.statSync(f).size > max) throw Error('Select a smaller text file');
  const s = fs.readFileSync(f, 'utf8');
  if (s.includes('\0') || s.includes('\ufffd')) throw Error('Not UTF-8 text');
  return s;
}
function save(f, s) {
  if (
    fs.existsSync(f) &&
    (!fs.statSync(f).isFile() ||
      fs.statSync(f).nlink > 1 ||
      !backups.snapshot(f, relative(f), 'Studio edit'))
  )
    throw Error('Could not back up file');
  fs.writeFileSync(f, s);
}
function inspect() {
  const files = fs.readdirSync(root()),
    types = [];
  for (const [f, label] of Object.entries({
    artisan: 'Laravel',
    'composer.json': 'PHP',
    'package.json': 'Node.js',
    'requirements.txt': 'Python',
    'pyproject.toml': 'Python',
    'Cargo.toml': 'Rust',
    'go.mod': 'Go',
    'pom.xml': 'Java',
    'docker-compose.yml': 'Docker',
  }))
    if (files.includes(f)) types.push(label);
  let pkg = {};
  try {
    pkg = JSON.parse(text(file('package.json')));
  } catch {}
  const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
  for (const n of ['react', 'vue', 'next', 'express', 'svelte', 'vite', 'electron'])
    if (deps.includes(n)) types.push(n);
  const missing = deps.filter(
    (d) => /^(?:@[\w.-]+\/)?[\w.-]+$/.test(d) && !fs.existsSync(path.join(root(), 'node_modules', d)),
  );
  return {
    types,
    scripts: Object.keys(pkg.scripts || {}),
    deps,
    missing,
    env: files.includes('.env'),
    db:
      files.some((x) => /\.(sqlite3?|db)$/i.test(x)) ||
      files.includes('prisma') ||
      files.includes('database'),
  };
}
function git(args) {
  return new Promise((resolve, reject) =>
    cp.execFile(
      'git',
      ['--no-pager', '--literal-pathspecs', ...args],
      {
        cwd: root(),
        windowsHide: true,
        timeout: 60000,
        maxBuffer: 3e6,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
      },
      (e, out, err) => (e ? reject(Error((err || e.message).slice(0, 1500))) : resolve(out || err)),
    ),
  );
}
async function source(a) {
  const dir = root();
  if (!fs.existsSync(path.join(dir, '.git'))) {
    if (a.action === 'summary') return null;
    throw Error('Open a Git repository root');
  }
  const f = a.path ? relative(file(a.path)) : '';
  const commands = {
    stage: ['add', '--', f],
    unstage: ['restore', '--staged', '--', f],
    commit: ['commit', '-m', a.value],
    pull: ['pull', '--ff-only'],
    push: ['push'],
    branch: ['switch', '-c', a.value],
    switch: ['switch', '--', a.value],
    ours: ['checkout', '--ours', '--', f],
    theirs: ['checkout', '--theirs', '--', f],
  };
  if (['status', 'summary'].includes(a.action)) {
    const [status, branches, log] = await Promise.all([
      git(['status', '--porcelain=v1', '-z', '--no-renames']),
      git(['branch', '--format=%(HEAD)%(refname:short)']),
      git(['log', '-20', '--pretty=%h %s']).catch(() => ''),
    ]);
    return {
      status: status.split('\0').filter(Boolean),
      branches: branches.trimEnd().split('\n').filter(Boolean),
      log,
    };
  }
  if (a.action === 'diff') {
    if (!f) throw Error('Select a file');
    if (a.newFile) return text(file(f), 200000);
    const parts = await Promise.all([
      git(['diff', '--no-ext-diff', '--no-textconv', '--cached', '--', f]),
      git(['diff', '--no-ext-diff', '--no-textconv', '--', f]),
    ]);
    return parts.join('\n');
  }
  if (!Object.hasOwn(commands, a.action)) throw Error('Unknown Git command');
  if (['stage', 'unstage', 'ours', 'theirs'].includes(a.action) && !f) throw Error('File required');
  if (['switch', 'branch'].includes(a.action) && !a.value?.match(/^[\w][\w./-]*$/))
    throw Error('Invalid branch');
  if (['ours', 'theirs'].includes(a.action) && !backups.snapshot(file(f), f, 'resolve conflict'))
    throw Error('Snapshot failed');
  return git(commands[a.action]);
}
function changes(a) {
  const entries = backups.list(5000).filter((e) => {
    try {
      return safe(e.absPath) === e.absPath && path.basename(e.stored) === e.stored;
    } catch {
      return false;
    }
  });
  if (!a.id)
    return entries.map(({ id, action, at, absPath }) => ({ id, action, at, path: relative(absPath) }));
  const entry = entries.find((e) => e.id === a.id);
  if (!entry) throw Error('Backup unavailable');
  const f = file(entry.absPath),
    stored = path.resolve('.omnidev', 'backups', entry.stored);
  if (a.restore) {
    save(f, fs.readFileSync(stored));
    return 'Restored';
  }
  if (/(^|[\\/])\.env|\.(pem|key)$/i.test(f)) throw Error('Sensitive file preview hidden');
  const mask = (s) =>
    s.replace(/^.*(?:password|secret|token|api[_-]?key|authorization).*$/gim, '[hidden]');
  const old = mask(text(stored, 256000)),
    now = fs.existsSync(f) ? mask(text(f, 256000)) : '';
  return (
    require('diff').createPatch(entry.file, old, now, 'Backup', 'Current', {
      context: 4,
      maxEditLength: 3000,
    }) || 'Diff too large'
  );
}
function archive(a) {
  const Zip = require('adm-zip'),
    src = file(a.path),
    dst = missing(file(a.to));
  if (a.action === 'zip') {
    const z = new Zip();
    let bytes = 0;
    function add(p) {
      safe(p);
      const st = fs.statSync(p);
      if (st.isDirectory()) {
        for (const n of fs.readdirSync(p))
          if (!['.git', '.omnidev', 'node_modules'].includes(n)) add(path.join(p, n));
      } else if (st.isFile()) {
        if ((bytes += st.size) > 64000000) throw Error('Archive exceeds 64 MB');
        z.addLocalFile(p, path.relative(path.dirname(src), path.dirname(p)));
      }
    }
    add(src);
    fs.writeFileSync(dst, z.toBuffer(), { flag: 'wx' });
  } else {
    if (fs.statSync(src).size > 64000000) throw Error('Archive exceeds 64 MB');
    const z = new Zip(src),
      entries = z.getEntries();
    if (entries.length > 5000 || entries.reduce((n, e) => n + e.header.size, 0) > 64000000)
      throw Error('Archive too large');
    const plan = entries.map((e) => {
      const name = e.entryName;
      if (/(^|[\\/])\.\.([\\/]|$)|^[/\\]|:/.test(name)) throw Error('Unsafe ZIP path');
      return [e, safe(name, dst)];
    });
    fs.mkdirSync(dst);
    for (const [e, p] of plan)
      if (!e.isDirectory) {
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, e.getData(), { flag: 'wx' });
      }
  }
}
function files(a) {
  const p = file(a.path);
  switch (a.action) {
    case 'show':
      require('electron').shell.showItemInFolder(p);
      break;
    case 'new':
      fs.writeFileSync(missing(p), '', { flag: 'wx' });
      break;
    case 'folder':
      fs.mkdirSync(missing(p));
      break;
    case 'move':
      fs.renameSync(p, missing(file(a.to)));
      break;
    case 'copy':
      fs.cpSync(p, missing(file(a.to)), {
        recursive: true,
        errorOnExist: true,
        force: false,
        filter: (f) => {
          safe(f);
          return true;
        },
      });
      break;
    case 'trash':
      return require('electron').shell.trashItem(p);
    case 'zip':
    case 'extract':
      archive(a);
      break;
    case 'preview':
      if (fs.statSync(p).size > 12e6) throw Error('Preview limit is 12 MB');
      return fs.readFileSync(p).toString('base64');
    case 'read':
      return text(p);
    case 'write':
      if (text(p) !== a.original) throw Error('File changed. Reload first.');
      save(p, a.value);
      break;
    default:
      throw Error('Unknown file action');
  }
}
function terminal(a, win) {
  let item = shells.get(a.id);
  if (a.action === 'close') {
    if (item) kill(item);
    return;
  }
  if (!item) {
    if (shells.size >= 8) throw Error('Maximum 8 terminals');
    const proc = cp.spawn(
      process.platform === 'win32' ? 'powershell.exe' : '/bin/sh',
      process.platform === 'win32' ? ['-NoLogo', '-NoProfile', '-Command', '-'] : ['-s'],
      { cwd: root(), windowsHide: true },
    );
    item = { proc, dir: root(), id: a.id };
    shells.set(a.id, item);
    const send = (s) => {
      if (!win.isDestroyed()) win.webContents.send('studio-output', { id: a.id, text: String(s) });
    };
    proc.stdout.on('data', send);
    proc.stderr.on('data', send);
    proc.stdin.on('error', send);
    proc.on('error', send);
    proc.on('close', () => {
      if (shells.get(a.id) === item) shells.delete(a.id);
      send('\n[Exited]\n');
    });
  }
  if (item.dir !== root()) throw Error('Close terminal before changing workspace');
  item.proc.stdin.write(a.value + '\n');
}
function kill(item) {
  if (process.platform === 'win32' && item.proc.pid)
    cp.execFile(
      'taskkill.exe',
      ['/PID', String(item.proc.pid), '/T', '/F'],
      { windowsHide: true },
      () => {},
    );
  else item.proc.kill();
  shells.delete(item.id);
}
function stop() {
  for (const s of shells.values()) kill(s);
}

function install(getWindow) {
  const { app, ipcMain, Notification } = require('electron');
  app.on('before-quit', stop);
  ipcMain.handle('studio', async (e, a) => {
    const win = getWindow();
    if (!win || e.sender !== win.webContents || e.senderFrame !== win.webContents.mainFrame)
      throw Error('Desktop window required');
    const project = require('./projects').getActive();
    if (a.op === 'desktop')
      return {
        startup: app.getLoginItemSettings().openAtLogin,
        version: app.getVersion(),
        packaged: app.isPackaged,
      };
    if (a.op === 'startup') {
      if (!app.isPackaged) throw Error('Use the installed application');
      app.setLoginItemSettings({ openAtLogin: !!a.value });
      return;
    }
    if (a.op === 'notify') {
      if (Notification.isSupported())
        new Notification({
          title: 'OmniDev Studio',
          body: 'Desktop notifications are enabled.',
        }).show();
      return;
    }
    if (a.op === 'updates') {
      if (!app.isPackaged) return 'Updates are only available in the installed release.';
      const u = require('electron-updater').autoUpdater;
      u.autoDownload = false;
      u.on('error', () => {});
      const r = await u.checkForUpdates();
      if (!r?.isUpdateAvailable) return 'Up to date';
      if (a.download) {
        await u.downloadUpdate();
        return 'Downloaded. Quit and restart to update.';
      }
      return 'Available ' + r.updateInfo.version;
    }
    if (a.op === 'stop' || a.op === 'pause') {
      access.pause(a.op === 'stop' || !!a.value);
      if (a.op === 'stop') {
        stop();
        const permissions = require('./permissions');
        for (const id of [...permissions.pendingApprovals.keys()])
          permissions.deny(id, 'Emergency stop');
        permissions.clearSessionApprovals();
        const jobs = require('./jobs');
        for (const j of jobs.listJobs('running')) jobs.cancelJob(j.id || j.job_id);
      }
      return;
    }
    if (!project || project.id !== a.project || path.resolve(project.path) !== root())
      throw Error('Open the workspace again');
    switch (a.op) {
      case 'database':
        return require('./studio-db')(a);
      case 'inspect':
        return inspect();
      case 'git':
        return source(a);
      case 'review':
        return require('./studio-review').review(a);
      case 'changes':
        return changes(a);
      case 'file':
        return files(a);
      case 'terminal':
        return terminal(a, win);
      case 'summary':
        return access.summary();
      case 'clear-events':
        return access.clearEvents();
      case 'policy':
        return access.configure(a);
      case 'issue':
        return access.issue(a.name, a.days, a.mode, require('./server').getMcpUrl());
      case 'revoke':
        return access.revoke(a.id);
      case 'stats':
        return {
          ram: Math.round((1 - os.freemem() / os.totalmem()) * 100),
          cpu: app
            .getAppMetrics()
            .reduce((s, p) => s + p.cpu.percentCPUUsage, 0)
            .toFixed(1),
        };
    }
    throw Error('Unknown action');
  });
}
module.exports = { install, stop, source, files, changes, inspect };
