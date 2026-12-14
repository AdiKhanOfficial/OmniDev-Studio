/**
 * OmniDev Studio — Private tool environment
 *
 * A self-contained, user-scope environment for the reverse-engineering tools,
 * so OmniDev never needs admin rights, never pollutes the system, and always
 * knows exactly where a tool landed.
 *
 * It is a Scoop installation placed inside OmniDev's own folder
 * (%LOCALAPPDATA%\OmniDev\env). Scoop installs portable apps without admin and
 * keeps every executable in one shims folder we control — which the tool
 * locator scans, so installs are detected reliably and are usable by the MCP
 * tools too. We never touch the user's global SCOOP; we set $env:SCOOP only for
 * the commands we run.
 */

'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const jobsManager = require('./jobs');

function envDir() {
  const LA = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  return path.join(LA, 'OmniDev', 'env');
}
function shimsDir() { return path.join(envDir(), 'shims'); }

function isInstalled() {
  try {
    const s = shimsDir();
    return fs.existsSync(path.join(s, 'scoop.cmd')) || fs.existsSync(path.join(s, 'scoop.ps1'));
  } catch { return false; }
}

function status() {
  return { installed: isInstalled(), dir: envDir(), shims: shimsDir() };
}

// Install Scoop into OmniDev's folder (no admin) and add the extras + java
// buckets. Runs as a tracked job so progress streams into the Jobs pane.
async function bootstrap() {
  const dir = envDir();
  const script = [
    "$ErrorActionPreference='Stop'",
    `$dir=${psLiteral(dir)}`,
    '$env:SCOOP=$dir',
    'New-Item -ItemType Directory -Force -Path $dir | Out-Null',
    'Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force',
    'if (-not (Test-Path "$dir\\shims\\scoop.cmd")) {',
    '  Invoke-RestMethod -Uri https://get.scoop.sh -OutFile "$env:TEMP\\omnidev-scoop-install.ps1";',
    '  & "$env:TEMP\\omnidev-scoop-install.ps1" -ScoopDir $dir;',
    '}',
    '$scoop="$dir\\shims\\scoop.cmd";',
    '& $scoop install git;',          // buckets need git
    '& $scoop bucket add extras;',    // ghidra, detect-it-easy, adb, dotnet-sdk
    '& $scoop bucket add java;',      // JDK for apktool/ghidra
    'Write-Output "OMNIDEV_ENV_DONE"'
  ].join('\n');

  const r = await jobsManager.runTracked({
    command: script,
    label: 'Set up OmniDev environment (Scoop)',
    timeout: 15 * 60 * 1000
  });

  return {
    ok: isInstalled(),
    jobOk: r.ok,
    output: [r.stdout, r.stderr].filter(Boolean).join('\n').slice(-6000),
    ...status()
  };
}

// Run a command with the private environment active (SCOOP set, env shims first
// on PATH so `scoop`, `python`, `dotnet` resolve to the private copies).
async function runInEnv(command, label) {
  const dir = envDir();
  const full = `$env:SCOOP=${psLiteral(dir)}; $env:Path=${psLiteral(shimsDir() + ';')}+$env:Path; ${command}`;
  return jobsManager.runTracked({
    command: full,
    label: label || command,
    timeout: 15 * 60 * 1000
  });
}

// Single-quote a string for safe use in PowerShell.
function psLiteral(s) { return "'" + String(s).replace(/'/g, "''") + "'"; }

module.exports = { envDir, shimsDir, status, isInstalled, bootstrap, runInEnv };
