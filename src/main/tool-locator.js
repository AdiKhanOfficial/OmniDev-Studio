/**
 * OmniDev Studio — External tool locator
 *
 * Finds a CLI tool reliably, even when its directory is NOT on the process
 * PATH. Many installers (winget "Links" shims, npm -g, pip user scripts,
 * dotnet global tools, scoop shims) drop binaries into well-known folders that
 * are not necessarily on PATH — so `where.exe <name>` fails right after an
 * install and sometimes even after a restart. We also scan those folders.
 *
 * Shared by re-setup.js (the RE tools pane) and tools/rebuild.js (the MCP RE
 * tools), so a tool installed from the UI is immediately usable by the agent.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const IS_WIN = process.platform === 'win32';
const EXE_EXTS = IS_WIN ? ['', '.exe', '.bat', '.cmd', '.ps1'] : [''];

// Cache the persisted (Machine+User) PATH briefly — reading it spawns a shell.
let _freshPath = null;
let _freshPathAt = 0;
function freshWindowsPath() {
  if (!IS_WIN) return null;
  const now = Date.now();
  if (_freshPath !== null && now - _freshPathAt < 4000) return _freshPath;
  try {
    const r = spawnSync('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-Command',
      "[Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')"
    ], { encoding: 'utf8', timeout: 10000, windowsHide: true });
    _freshPath = (r.status === 0 && r.stdout.trim()) ? r.stdout.trim() : '';
  } catch { _freshPath = ''; }
  _freshPathAt = now;
  return _freshPath;
}

// Add a Scoop apps root's bin folders. Scans each app's version folders
// directly (and 'current'), because a 'current' junction can be missing or
// broken — and some packages (e.g. gcc) don't shim every binary (objdump).
function pushScoopAppDirs(dirs, appsRoot) {
  let apps;
  try { apps = fs.readdirSync(appsRoot); } catch { return; }
  for (const app of apps) {
    const appDir = path.join(appsRoot, app);
    let subs;
    try { subs = fs.readdirSync(appDir); } catch { continue; }
    for (const sub of subs) {               // version folders + 'current'
      const d = path.join(appDir, sub);
      dirs.push(d, path.join(d, 'bin'), path.join(d, 'Scripts'));
    }
  }
}

// Standard folders installers use that may not be on PATH.
function candidateDirs() {
  const dirs = [];
  if (!IS_WIN) {
    const home = os.homedir();
    dirs.push('/usr/local/bin', '/usr/bin', '/opt/homebrew/bin',
      path.join(home, '.local', 'bin'), path.join(home, '.dotnet', 'tools'),
      path.join(home, '.cargo', 'bin'));
    return dirs;
  }
  const home = os.homedir();
  const LA = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const AD = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
  const PF = process.env.ProgramFiles || 'C:\\Program Files';
  const PF86 = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';

  dirs.push(
    path.join(LA, 'Microsoft', 'WinGet', 'Links'),  // winget CLI shims
    path.join(AD, 'npm'),                            // npm -g
    path.join(home, '.dotnet', 'tools'),             // dotnet global tools
    path.join(home, 'scoop', 'shims')                // scoop (user default)
  );

  // OmniDev's own private environment (scoop installed into our folder).
  const omniEnv = path.join(LA, 'OmniDev', 'env');
  dirs.push(path.join(omniEnv, 'shims'));
  pushScoopAppDirs(dirs, path.join(omniEnv, 'apps'));

  // Python user + program Scripts dirs (pip console scripts: capa, floss, frida)
  for (const base of [path.join(AD, 'Python'), path.join(LA, 'Programs', 'Python'), 'C:\\Python', PF]) {
    try {
      for (const d of fs.readdirSync(base)) {
        if (/^Python/i.test(d)) dirs.push(path.join(base, d, 'Scripts'), path.join(base, d));
      }
    } catch { /* ignore */ }
  }

  // scoop (user default) app bin folders
  pushScoopAppDirs(dirs, path.join(home, 'scoop', 'apps'));

  // radare2 / Ghidra common install roots (winget / manual)
  for (const root of [PF, PF86]) {
    dirs.push(path.join(root, 'radare2', 'bin'), path.join(root, 'radare2'));
    try {
      for (const d of fs.readdirSync(root)) {
        if (/^ghidra/i.test(d)) { dirs.push(path.join(root, d), path.join(root, d, 'support')); }
        if (/^radare2/i.test(d)) { dirs.push(path.join(root, d), path.join(root, d, 'bin')); }
      }
    } catch { /* ignore */ }
  }

  return dirs;
}

// Resolve via PATH (using the freshly persisted PATH on Windows).
function viaPath(name, freshPath) {
  let env;
  if (freshPath) {
    const base = process.env.PATH || process.env.Path || '';
    const merged = base ? `${base};${freshPath}` : freshPath;
    env = { ...process.env, PATH: merged, Path: merged };
  }
  try {
    const r = spawnSync(IS_WIN ? 'where.exe' : 'which', [name], {
      encoding: 'utf8', timeout: 8000, windowsHide: true, ...(env ? { env } : {})
    });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim().split('\n')[0].trim();
  } catch { /* ignore */ }
  return null;
}

// Scan known folders for a file matching one of the names (+ exe extensions).
function viaDirs(names, extraDirs) {
  const dirs = [...candidateDirs(), ...(extraDirs || [])];
  for (const dir of dirs) {
    for (const raw of names) {
      const hasExt = /\.[a-z0-9]+$/i.test(raw);
      const tries = hasExt ? [raw] : EXE_EXTS.map(e => raw + e);
      for (const fname of tries) {
        const full = path.join(dir, fname);
        try { if (fs.existsSync(full) && fs.statSync(full).isFile()) return full; } catch { /* ignore */ }
      }
    }
  }
  return null;
}

/**
 * Locate a tool. `names` is one or more candidate binary names (with or without
 * extension). `opts.extraDirs` adds folders to scan. `opts.freshPath` lets a
 * caller reuse a single PATH read across many lookups.
 * Returns the resolved absolute path, or null.
 */
function locate(names, opts = {}) {
  const list = Array.isArray(names) ? names : [names];
  const fp = opts.freshPath !== undefined ? opts.freshPath : freshWindowsPath();
  for (const n of list) {
    const hit = viaPath(n, fp);
    if (hit) return hit;
  }
  return viaDirs(list, opts.extraDirs);
}

module.exports = { locate, freshWindowsPath, candidateDirs };
