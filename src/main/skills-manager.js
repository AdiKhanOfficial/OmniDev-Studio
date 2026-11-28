/**
 * OmniDev Studio — Client Skills Manager
 *
 * Lists and enable/disables the SKILL.md-based skills used by external agents
 * (Claude Code, Codex, Antigravity). Disabling a skill moves its folder out of
 * the client's skills directory so the agent no longer loads it — saving the
 * tokens its description would otherwise consume on every request.
 *
 * Disabled skills are parked in a sibling ".omnidev-disabled-skills" folder and
 * can be re-enabled anytime (nothing is deleted).
 */

const fs = require('fs');
const path = require('path');
const { getSkillsDirectory } = require('./mcp-clients');

const CLIENTS = ['claude', 'codex', 'antigravity'];
const CLIENT_LABELS = { claude: 'Claude Code', codex: 'Codex', antigravity: 'Antigravity' };

function disabledDir(activeDir) {
  return path.join(path.dirname(activeDir), '.omnidev-disabled-skills');
}

function parseFrontmatter(md) {
  const m = md.match(/^﻿?---\s*\r?\n([\s\S]*?)\r?\n---/);
  const out = {};
  if (!m) return out;
  for (const line of m[1].split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i < 0) continue;
    const k = line.slice(0, i).trim().toLowerCase();
    let v = line.slice(i + 1).trim().replace(/^["']|["']$/g, '');
    if (k === 'name' || k === 'description') out[k] = v;
  }
  return out;
}

function scanDir(dir, enabled) {
  if (!fs.existsSync(dir)) return [];
  let entries;
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; }
  const out = [];
  for (const e of entries) {
    if (!e.isDirectory()) continue;
    const skillMd = path.join(dir, e.name, 'SKILL.md');
    if (!fs.existsSync(skillMd)) continue;
    let fm = {};
    try { fm = parseFrontmatter(fs.readFileSync(skillMd, 'utf8')); } catch {}
    let desc = fm.description || '';
    if (desc.length > 220) desc = desc.slice(0, 220) + '…';
    out.push({ folder: e.name, name: fm.name || e.name, description: desc, enabled });
  }
  return out;
}

function listClientSkills(client) {
  let activeDir;
  try { activeDir = getSkillsDirectory(client); } catch { return { installed: false, skills: [] }; }
  const active = scanDir(activeDir, true);
  const disabled = scanDir(disabledDir(activeDir), false);
  const skills = [...active, ...disabled].sort((a, b) => a.name.localeCompare(b.name));
  return { client, label: CLIENT_LABELS[client], dir: activeDir, installed: fs.existsSync(activeDir) || disabled.length > 0, skills };
}

function listAll() {
  return CLIENTS.map(c => listClientSkills(c));
}

function setEnabled(client, folder, enabled) {
  const activeDir = getSkillsDirectory(client);
  const parked = disabledDir(activeDir);
  const from = enabled ? path.join(parked, folder) : path.join(activeDir, folder);
  const to = enabled ? path.join(activeDir, folder) : path.join(parked, folder);
  if (!fs.existsSync(from)) throw new Error(`Skill folder "${folder}" not found for ${CLIENT_LABELS[client] || client}.`);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  if (fs.existsSync(to)) throw new Error(`A skill folder named "${folder}" already exists at the destination.`);
  fs.renameSync(from, to);
  return { client, folder, enabled };
}

module.exports = { listClientSkills, listAll, setEnabled, CLIENTS, CLIENT_LABELS };
