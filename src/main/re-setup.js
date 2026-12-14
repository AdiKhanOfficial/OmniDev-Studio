/**
 * OmniDev Studio — Reverse Engineering Tool Setup
 *
 * Catalog of the external RE tools OmniDev's RE/rebuild MCP tools can drive
 * (radare2, Ghidra, YARA, jadx, apktool, Frida, capa, FLOSS, …), with live
 * installed/not-installed detection and ON-DEMAND one-click installation.
 *
 * Installs run through the jobs manager (like every other external tool), so
 * they appear in the Live Activity / Jobs pane with streaming output and a
 * cancel button instead of running invisibly.
 *
 * This is the UI-facing catalog. The `install_re_tool` MCP tool in
 * tools/rebuild.js stays as the agent-facing equivalent.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawnSync } = require('child_process');
const jobsManager = require('./jobs');
const locator = require('./tool-locator');
const { freshWindowsPath } = locator;

const IS_WIN = process.platform === 'win32';

// Resolve a tool anywhere it is commonly installed — PATH plus the known
// shim/script folders (winget Links, npm -g, pip Scripts, dotnet tools, scoop).
// Many of those are NOT on PATH, so a PATH-only check misses freshly installed
// tools even after a restart. freshPath (optional) reuses one PATH read.
function findTool(names, freshPath) {
  return locator.locate(names, freshPath !== undefined ? { freshPath } : {});
}

// Find a REAL Python interpreter — not the Microsoft Store execution-alias
// stubs in WindowsApps, which look like python.exe/pip.exe but only open the
// Store and never install anything. Verified by actually printing a version.
let _pythonCache; let _pythonAt = 0;
function findRealPython() {
  if (_pythonCache !== undefined && Date.now() - _pythonAt < 5000) return _pythonCache;
  const cands = [];
  if (IS_WIN) {
    const LA = process.env.LOCALAPPDATA || '';
    const PF = process.env.ProgramFiles || '';
    for (const base of [path.join(LA, 'Programs', 'Python'), 'C:\\', PF]) {
      try {
        for (const d of fs.readdirSync(base)) {
          if (/^Python\d/i.test(d)) cands.push(path.join(base, d, 'python.exe'));
        }
      } catch { /* ignore */ }
    }
  }
  cands.push('python3', 'python');
  _pythonCache = null;
  for (const c of cands) {
    if (String(c).toLowerCase().includes('windowsapps')) continue; // Store stub
    try {
      const r = spawnSync(c, ['--version'], { encoding: 'utf8', timeout: 8000, windowsHide: true });
      if (r.status === 0 && /Python \d/.test(`${r.stdout || ''}${r.stderr || ''}`)) { _pythonCache = c; break; }
    } catch { /* ignore */ }
  }
  _pythonAt = Date.now();
  return _pythonCache;
}

// Ask the real Python where it puts console scripts (both the main and the
// per-user "nt_user" locations). pip installs frida-tools/capa/floss there, and
// for a Microsoft Store Python that folder is deep under LocalCache — not
// anywhere our static dir list would guess. Cached briefly.
let _pyDirs; let _pyDirsAt = 0;
function pythonScriptsDirs() {
  if (_pyDirs !== undefined && Date.now() - _pyDirsAt < 5000) return _pyDirs;
  _pyDirs = [];
  const py = findRealPython();
  if (py) {
    try {
      const code = "import sysconfig\nprint(sysconfig.get_path('scripts'))\ntry:\n print(sysconfig.get_path('scripts','nt_user'))\nexcept Exception:\n pass";
      const r = spawnSync(py, ['-c', code], { encoding: 'utf8', timeout: 8000, windowsHide: true });
      if (r.status === 0 && r.stdout) {
        _pyDirs = r.stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
      }
    } catch { /* ignore */ }
  }
  _pyDirsAt = Date.now();
  return _pyDirs;
}

// winget is scriptable only with the agreement/silent flags.
const WG = (id) =>
  `winget install -e --id ${id} --accept-package-agreements --accept-source-agreements --disable-interactivity`;

/**
 * The catalog. Each entry:
 *  id          stable key used by the UI and IPC
 *  label       display name
 *  category    grouping in the pane
 *  desc        one-line purpose
 *  check       binary name(s) to detect on PATH
 *  url         homepage / download page (for manual installs)
 *  installers  map of { winget|scoop|choco|pip|npm|dotnet } -> full command
 *  manual      human instructions when no auto-installer applies
 *  essential   part of the lightweight "core" set
 */
const RE_TOOLS = [
  {
    id: 'radare2', label: 'radare2', category: 'Core',
    desc: 'Full reverse-engineering framework (disassembly, analysis, patching). Powers run_r2.',
    check: ['r2', 'radare2', 'r2.exe', 'radare2.exe'],
    url: 'https://rada.re/n/radare2.html', essential: true,
    installers: { winget: WG('radareorg.radare2'), scoop: 'scoop install radare2' }
  },
  {
    id: 'yara', label: 'YARA', category: 'Core',
    desc: 'Pattern-matching engine for malware family / IOC detection. Powers yara_scan.',
    check: ['yara', 'yara.exe'],
    url: 'https://virustotal.github.io/yara/', essential: true,
    installers: { winget: WG('VirusTotal.YARA') }
  },
  {
    id: 'upx', label: 'UPX', category: 'Core',
    desc: 'Executable packer / unpacker. Powers upx_unpack.',
    check: ['upx', 'upx.exe'],
    url: 'https://upx.github.io/', essential: true,
    installers: { winget: WG('UPX.UPX'), scoop: 'scoop install upx' }
  },
  {
    id: 'objdump', label: 'objdump (binutils)', category: 'Core',
    desc: 'GNU binutils disassembler. Secondary backend for disassemble_bytes.',
    check: ['objdump', 'objdump.exe'],
    url: 'https://www.gnu.org/software/binutils/', essential: true,
    installers: { winget: WG('GnuWin32.Binutils'), scoop: 'scoop install binutils' }
  },
  {
    id: 'die', label: 'Detect It Easy', category: 'Core',
    desc: 'Packer / compiler / protector detection (diec). Powers detect_packer.',
    check: ['diec', 'diec.exe'],
    url: 'https://github.com/horsicq/DIE-engine/releases',
    installers: { scoop: 'scoop install detect-it-easy' },
    manual: 'Download DIE (the diec.exe console build) from the releases page and add it to PATH.'
  },

  {
    id: 'ghidra', label: 'Ghidra', category: 'Decompilers',
    desc: 'NSA reverse-engineering suite with a decompiler. Powers ghidra_decompile.',
    check: ['ghidraRun', 'ghidraRun.bat', 'ghidra', 'analyzeHeadless', 'analyzeHeadless.bat'],
    url: 'https://ghidra-sre.org/',
    installers: { scoop: 'scoop bucket add extras; scoop bucket add java; scoop install temurin-jdk; scoop install ghidra' },
    manual: 'Needs a JDK 17+. With Scoop: "scoop bucket add extras; scoop install ghidra". Otherwise download from ghidra-sre.org, extract, and add its support/ folder to PATH.'
  },
  {
    id: 'jadx', label: 'JADX', category: 'Decompilers',
    desc: 'Dex → Java decompiler for APK / DEX / JAR. Powers jadx_decompile.',
    check: ['jadx', 'jadx.bat', 'jadx.exe'],
    url: 'https://github.com/skylot/jadx/releases',
    installers: { winget: WG('skylot.jadx'), scoop: 'scoop install jadx' }
  },
  {
    id: 'apktool', label: 'APKTool', category: 'Decompilers',
    desc: 'APK disassembler / rebuilder (Smali). Powers apk_decode / apk_rebuild.',
    check: ['apktool', 'apktool.bat'],
    url: 'https://apktool.org/',
    installers: { winget: WG('REAndroid.APKTool'), scoop: 'scoop install apktool' },
    manual: 'Needs Java. With Scoop: "scoop install apktool". Otherwise download apktool.bat + apktool.jar from apktool.org into a PATH folder.'
  },
  {
    id: 'ilspycmd', label: 'ILSpy (ilspycmd)', category: 'Decompilers',
    desc: '.NET EXE/DLL → C# decompiler. Powers dotnet_decompile. (needs .NET SDK)',
    check: ['ilspycmd', 'ilspycmd.exe'],
    url: 'https://github.com/icsharpcode/ILSpy',
    installers: { dotnet: 'dotnet tool install -g ilspycmd' },
    manual: 'Install the .NET SDK, then run: dotnet tool install -g ilspycmd'
  },

  {
    id: 'capa', label: 'capa', category: 'Analysis',
    desc: 'Detects capabilities + maps to MITRE ATT&CK. Powers capa_analyze. (needs Python)',
    check: ['capa', 'capa.exe'],
    url: 'https://github.com/mandiant/capa/releases',
    installers: { pip: 'pip install flare-capa' },
    manual: 'Install Python, then: pip install flare-capa — or grab the standalone capa.exe from releases.'
  },
  {
    id: 'floss', label: 'FLOSS', category: 'Analysis',
    desc: 'Extracts obfuscated / stack / encoded strings. Powers floss_strings. (needs Python)',
    check: ['floss', 'floss.exe'],
    url: 'https://github.com/mandiant/flare-floss/releases',
    installers: { pip: 'pip install flare-floss' },
    manual: 'Install Python, then: pip install flare-floss — or grab the standalone floss.exe from releases.'
  },

  {
    id: 'frida', label: 'Frida', category: 'Dynamic',
    desc: 'Dynamic instrumentation / live function tracing. Powers frida_ps / frida_trace.',
    check: ['frida', 'frida.exe', 'frida-ps', 'frida-ps.exe'],
    url: 'https://frida.re/',
    installers: { pip: 'pip install frida-tools' },
    manual: 'Needs Python. Install Python (e.g. winget install Python.Python.3.12), then: pip install frida-tools. (The npm "frida" package is only the Node bindings, not the CLI.)'
  },
  {
    id: 'adb', label: 'ADB (platform-tools)', category: 'Dynamic',
    desc: 'Android Debug Bridge for device / emulator work alongside APK tools.',
    check: ['adb', 'adb.exe'],
    url: 'https://developer.android.com/tools/releases/platform-tools',
    installers: { winget: WG('Google.PlatformTools') },
    manual: 'Download Android SDK Platform-Tools and add it to PATH.'
  },
  {
    id: 'prettier', label: 'Prettier', category: 'Dynamic',
    desc: 'JS/CSS/HTML formatter — makes unminify_js output readable.',
    check: ['prettier', 'prettier.cmd'],
    url: 'https://prettier.io/',
    installers: { npm: 'npm install -g prettier' },
    manual: 'Install Node.js, then: npm install -g prettier'
  }
];

const CATEGORIES = ['Core', 'Decompilers', 'Analysis', 'Dynamic'];
// Preference order when a tool offers several installers.
const PM_ORDER = ['dotnet', 'npm', 'pip', 'winget', 'scoop', 'choco'];

function byId(id) {
  const t = RE_TOOLS.find(x => x.id === id);
  if (!t) throw new Error(`Unknown RE tool: ${id}`);
  return t;
}

// Which package managers exist on this machine.
function packageManagers() {
  return {
    winget: !!findTool(['winget', 'winget.exe']),
    scoop: !!findTool(['scoop', 'scoop.cmd', 'scoop.ps1']),
    choco: !!findTool(['choco', 'choco.exe']),
    // pip only counts if a REAL Python exists (not the Store alias stubs).
    pip: !!findRealPython(),
    npm: !!findTool(['npm', 'npm.cmd']),
    dotnet: !!findTool(['dotnet', 'dotnet.exe'])
  };
}

// Pick the best available installer for a tool, or null if none can run here.
// pip commands are rewritten to run through the real Python ("py -m pip") so
// they don't hit the Microsoft Store stub.
function pickInstaller(tool, pm) {
  for (const m of PM_ORDER) {
    if (!tool.installers || !tool.installers[m] || !pm[m]) continue;
    let cmd = tool.installers[m];
    if (m === 'pip') {
      const py = findRealPython();
      if (!py) continue;
      const pkg = cmd.replace(/^pip\d*\s+install\s+/i, '');
      cmd = `& "${py}" -m pip install ${pkg}`;
    }
    return { method: m, cmd };
  }
  return null;
}

function toolStatus(tool, pm, freshPath, extraDirs) {
  const location = locator.locate(tool.check, { freshPath, extraDirs });
  const chosen = pickInstaller(tool, pm);
  return {
    id: tool.id,
    label: tool.label,
    category: tool.category,
    description: tool.desc,
    url: tool.url || null,
    essential: !!tool.essential,
    installed: !!location,
    location: location || null,
    canAutoInstall: !!chosen,
    installMethod: chosen ? chosen.method : null,
    manual: tool.manual || null,
    installers: tool.installers || {}
  };
}

function listTools() {
  const fp = freshWindowsPath();
  const pyDirs = pythonScriptsDirs();
  const pm = packageManagers();
  return {
    platform: process.platform,
    packageManagers: pm,
    categories: CATEGORIES,
    tools: RE_TOOLS.map(t => toolStatus(t, pm, fp, pyDirs))
  };
}

// Full, current status for a single tool (used to update one card after an
// install without re-scanning the whole catalog).
function statusOf(id) {
  return toolStatus(byId(id), packageManagers(), freshWindowsPath(), pythonScriptsDirs());
}

function checkTool(id) {
  const t = byId(id);
  const location = findTool(t.check);
  return { id, installed: !!location, location: location || null };
}

// Actually run the install (as a tracked job). Resolves with the outcome.
async function installTool(id) {
  const tool = byId(id);

  const existing = findTool(tool.check);
  if (existing) return { ok: true, id, alreadyInstalled: true, location: existing };

  const pm = packageManagers();
  const chosen = pickInstaller(tool, pm);
  if (!chosen) {
    return {
      ok: false, id, needsManual: true,
      manual: tool.manual || 'No supported package manager found on this machine.',
      url: tool.url || null,
      error: `No supported package manager (${PM_ORDER.join(', ')}) available to auto-install ${tool.label}.`
    };
  }

  const r = await jobsManager.runTracked({
    command: chosen.cmd,
    label: `Install ${tool.label}`,
    timeout: 15 * 60 * 1000
  });

  // Verify by scanning PATH *and* the known install folders (winget Links,
  // npm/dotnet/scoop) plus the real Python's scripts dirs — the installer
  // usually drops the binary somewhere not yet on this process's PATH.
  const location = locator.locate(tool.check, { freshPath: freshWindowsPath(), extraDirs: pythonScriptsDirs() });
  const installed = !!location;
  // The install command itself succeeded but the binary isn't detectable yet.
  const pendingPath = !installed && r.ok;
  return {
    ok: installed || pendingPath,
    id,
    method: chosen.method,
    command: chosen.cmd,
    installed,
    pendingPath,
    location: location || null,
    jobFailed: !r.ok,
    timedOut: r.timedOut,
    output: [r.stdout, r.stderr].filter(Boolean).join('\n').slice(-4000),
    hint: installed ? undefined
      : pendingPath ? 'Installed, but not yet on PATH — restart OmniDev (or your terminal) so it is detected.'
      : (tool.manual || `The installer did not complete. Try manually: ${chosen.cmd}`)
  };
}

module.exports = { listTools, statusOf, checkTool, installTool, findTool, RE_TOOLS, CATEGORIES };
