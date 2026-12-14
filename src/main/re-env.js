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
// buckets. Idempotent: a re-run skips anything already present (no
// re-downloads) and finishes fast. Runs as a tracked job so the STEP lines
// stream into the Jobs pane. Concurrent calls share one job.
let _bootstrapPromise = null;
function bootstrap() {
  if (_bootstrapPromise) return _bootstrapPromise;       // coalesce double-clicks
  _bootstrapPromise = _doBootstrap().finally(() => { _bootstrapPromise = null; });
  return _bootstrapPromise;
}
function isBootstrapping() { return !!_bootstrapPromise; }

async function _doBootstrap() {
  const dir = envDir();
  const script = [
    "$ErrorActionPreference='Stop'",
    `$dir=${psLiteral(dir)}`,
    '$env:SCOOP=$dir',
    'New-Item -ItemType Directory -Force -Path $dir | Out-Null',
    'Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass -Force',
    '$scoop="$dir\\shims\\scoop.cmd"',
    'if (-not (Test-Path $scoop)) {',
    '  Write-Output "STEP 1/3 Installing Scoop (one-time download)...";',
    '  Invoke-RestMethod -Uri https://get.scoop.sh -OutFile "$env:TEMP\\omnidev-scoop-install.ps1";',
    '  & "$env:TEMP\\omnidev-scoop-install.ps1" -ScoopDir $dir;',
    '} else { Write-Output "STEP 1/3 Scoop already installed - skipping."; }',
    'if (-not (Test-Path "$dir\\shims\\git.exe")) {',
    '  Write-Output "STEP 2/3 Installing git (needed for tool buckets)...";',
    '  & $scoop install git;',
    '} else { Write-Output "STEP 2/3 git already present - skipping."; }',
    'Write-Output "STEP 3/3 Checking tool buckets...";',
    '$have = (& $scoop bucket list | Out-String)',
    'foreach ($b in @("extras","java")) {',
    '  if ($have -notmatch $b) { Write-Output ("  adding bucket " + $b + "..."); & $scoop bucket add $b; }',
    '  else { Write-Output ("  bucket " + $b + " already added."); }',
    '}',
    'Write-Output "OMNIDEV_ENV_DONE - environment ready."'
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

module.exports = { envDir, shimsDir, status, isInstalled, isBootstrapping, bootstrap, runInEnv };
