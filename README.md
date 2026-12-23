<div align="center">

<img src="assets/logo.svg" alt="OmniDev Studio Logo" width="160" height="160">

# OmniDev Studio
### AI-powered desktop development workspace & MCP server

[![Version](https://img.shields.io/badge/Version-1.5.0-60edc7?style=for-the-badge)](https://github.com/AdiKhanOfficial/OmniDev-Studio/releases)
[![Node.js](https://img.shields.io/badge/Node.js-18%2B-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)](https://nodejs.org/)
[![Electron](https://img.shields.io/badge/Electron-45.3.4-47848F?style=for-the-badge&logo=electron&logoColor=white)](https://www.electronjs.org/)
[![MCP](https://img.shields.io/badge/Protocol-Model%20Context%20Protocol%20(JSON--RPC%202.0)-007acc?style=for-the-badge)](https://modelcontextprotocol.io/)
[![Ngrok](https://img.shields.io/badge/Tunnel-Ngrok%20Encrypted-1f1e24?style=for-the-badge&logo=ngrok&logoColor=white)](https://ngrok.com/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=for-the-badge)](LICENSE)

**Turn ChatGPT, Claude, and any MCP-compatible AI into an autonomous local software engineer on your machine, one that can now also see and use your desktop.**

[What's new](#-whats-new-in-140) • [Key Features](#-key-features) • [Screen sharing & automation](#%EF%B8%8F-live-screen-sharing--desktop-automation) • [Developer Tools](#-developer-tools-workbench) • [Getting Started](#-getting-started) • [MCP Tools](#%EF%B8%8F-available-mcp-tools-100) • [Security](#-security--sandboxing-model) • [Building](#-building-the-desktop-executable)

</div>

---

## 📖 Overview

**OmniDev Studio** is an Electron desktop app and MCP server for your local files, terminal, processes, databases, Git repositories and development servers. It offers a loopback connection for local clients (Claude Code, Codex, Antigravity) and an optional ngrok HTTPS tunnel for remote clients (ChatGPT, Claude, Gemini CLI). Both use a tokenized MCP URL.

With OmniDev Studio, an AI model can inspect a codebase, write and edit files surgically, run PowerShell/Bash commands, run background servers, manage Git, query MySQL and SQLite, drive a headless browser, reverse-engineer binaries and APKs, run scheduled automations, and, with your consent, see your screen and click, scroll and type on your Windows desktop.

---

## 🆕 What's new in 1.5.0

- **Light theme removed** — dark-only app; four themes remain: Midnight, Graphite, Ocean, OLED. Users on light auto-fallback to Midnight.
- **Database table view in sidebar** — clicking a table opens results inline in the sidebar panel with live row filter, row-limit selector (50/100/500/1000), and SQL input instead of a modal dialog.
- **Review: Accept All** — bulk-accept all pending AI file changes instead of one by one.
- **Activity: Clear** — clear activity logs for the current workspace.
- **Update check fix** — returns a friendly message in dev mode instead of an unhandled error.

### Previous: 1.4.0

### Live screen sharing & desktop automation (`live_desktop`)
- The connected AI can **see your primary screen in real time** and **click, scroll, type and show on-screen notes**, all through one MCP tool. This is the same kind of "AI that sees and uses your computer" automation that apps like **Sky** do, but OmniDev does it **through MCP**, so any MCP client you already use (Claude, ChatGPT, Codex and others) can drive your desktop.
- Faster, smoother capture: reused capture buffers, JPEG quality 55, frame refresh every 50 ms after an idle capture and fresh frames reused for 60 ms, which comes to roughly 15 to 18 frames per second on a typical machine.
- Snappier input: shorter cursor glide, 16 ms settle after an action, 40 ms target polling, 80 ms between scroll steps, 6 s worker timeout.
- A purple **Sharing** pill stays on top while a session is active. Click it to stop and revoke access at once.
- New setting **Allow desktop control without prompt** (Settings) for a one-time saved permission, so you aren't asked on every start.

### Automation
- **Cron triggers** join interval and file-change triggers in **Settings → Automation & Safety**, so any MCP tool can run on a five-field cron schedule in local time.

### Developer Tools redesign (Workbench)
- All 12 sections rebuilt with a **grouped sidebar with icons**: Workspace (Project, Files, Search, Source control), AI changes (Activity, Review, Recovery, MCP access), Tools (Terminal, Utilities) and App (Preferences, Welcome).
- New touches: project overview card with quick actions and a script grid, folder chips in Files, filter tabs in Activity, a compare pane with Restore in Recovery, a Copy button and Enter-to-send in the Utilities HTTP client, and switch-style toggles. Works on all five themes.

### Interface polish
- Activity rail switches panes instantly on press and shows a fast floating tooltip with each icon's name.
- The **Theme** button is now an icon that cycles all four themes: Midnight, Graphite, Ocean and OLED.
- The workspace home page is cleaner, with **Changes** (Git) and **Recent files** cards.
- The bottom panel (Terminal / AI Execution Log / Server Output) starts collapsed for more editor space.
- Redesigned minimize, maximize/restore and close buttons.

### Also included since 1.3.0
- **Scoped MCP access**: expiring project keys (read-only or normal) shareable as a URL or QR code, with per-client activity.
- **AI change review**: see every file the AI changed, compare before and after, accept or undo per file or per session.
- **Database browser** with SQL history, schema view, CSV / JSON / Excel export and safe inline editing.
- New test scripts for the studio, MCP, renderer, MariaDB and live desktop.

---

## 🏗️ Architecture

```mermaid
flowchart TD
    subgraph Cloud["🌐 AI Clients"]
        ChatGPT["ChatGPT Web & Desktop<br/>(Custom MCP Plugin)"]
        Claude["Claude Desktop / Web / Code<br/>(MCP Client)"]
        Local["Codex / Antigravity / Gemini CLI"]
    end

    subgraph Tunnel["🔒 Transport"]
        Ngrok["Ngrok TLS Tunnel (remote)"]
        Loop["Loopback (local)"]
        TokenAuth{"Path-Token Filter<br/>/mcp/:secretToken"}
    end

    subgraph OmniDev["⚡ OmniDev Studio (Local Electron Desktop)"]
        Server["Express Engine<br/>Port 3721 (JSON-RPC 2.0)"]
        Access{"Studio Access<br/>Primary key / scoped project keys"}
        PermissionMgr{"Smart Policy Engine<br/>Auto-Approve / Manual / per-tool matrix"}
        JobMgr["Async Process Manager<br/>Streaming Shell Runner (job_id)"]
        WorkspaceMgr["Workspace Sandbox Jail<br/>File Watcher & Path Boundary"]
        Live["Live Desktop Worker<br/>Screen capture + input (PowerShell)"]
        Triggers["Automation Triggers<br/>Cron / Interval / File change"]
        Review["Review, Backups & Checkpoints"]
        UI["Desktop UI<br/>CodeMirror Editor + Developer Tools"]
    end

    subgraph OS["💻 Local Operating System"]
        FS["Workspace Directory"]
        Terminal["PowerShell / CMD / Bash"]
        Desktop["Windows Desktop<br/>(primary display)"]
        DB["MySQL / MariaDB / SQLite"]
    end

    ChatGPT --> Ngrok
    Claude --> Ngrok
    Local --> Loop
    Ngrok --> TokenAuth
    Loop --> TokenAuth
    TokenAuth -->|Valid Secret Token| Server
    TokenAuth -.->|Invalid / Direct / Bot| Block["403 Forbidden"]

    Server --> Access --> PermissionMgr
    PermissionMgr -->|Approved| JobMgr
    PermissionMgr -->|Approved| WorkspaceMgr
    PermissionMgr -->|Approved + local consent| Live
    Triggers --> PermissionMgr

    JobMgr --> Terminal
    WorkspaceMgr --> FS
    WorkspaceMgr --> Review
    Live --> Desktop
    Server --> DB
    WorkspaceMgr -->|Instant fs.watch Events| UI
    JobMgr -->|Live Output Stream| UI
```

---

## ✨ Key Features

### 1. 🎨 Desktop interface
- **Frameless custom title bar** with redesigned minimize, maximize/restore and close buttons.
- **Five themes**: Midnight, Graphite (default), Ocean, Light and OLED. The Theme icon in the title bar cycles them; your choice is remembered.
- **Activity rail** with instant pane switching and fast tooltips: Explorer, Activity, Skills, Tools & Permissions, Audit History, Checkpoints, Live Preview, Database and Reverse Engineering.
- **Workspace home** with project files search, a Git **Changes** card, **Recent files**, project notes, recent workspaces and the command palette.
- **CodeMirror editor** with tabs, Git change marks and a read-only split reference view.
- **Bottom panel** (Terminal / AI Execution Log / Server Output), collapsed by default and resizable.
- **System tray**: optionally minimize to tray on close so your AI client keeps working in the background.
- **Command palette** with <kbd>Ctrl</kbd>+<kbd>K</kbd>, plus <kbd>Ctrl</kbd>+<kbd>P</kbd> file finder and <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd> project search.

### 2. 🖥️ Live screen sharing & desktop automation
The AI sees your screen and works on it like a person would. See the [full section below](#%EF%B8%8F-live-screen-sharing--desktop-automation).

### 3. ⏰ Automation triggers
Run any MCP tool automatically on a cron schedule, every N minutes, or when workspace files change. See [Automation](#-automation-triggers).

### 4. 🧰 Developer Tools (Workbench)
A redesigned 12-section workbench for your project, files, search, source control, AI activity, review, recovery, MCP access, terminal shells, HTTP utilities and preferences. See [Developer Tools](#-developer-tools-workbench).

### 5. ⚡ 100+ MCP tools
Filesystem, terminal, Git, processes, ports, HTTP, MySQL, SQLite, Docker, headless browser, scaffolding, checkpoints, secrets vault, reverse engineering, APK / JAR / .NET rebuild and live desktop. The live tool count is reported to the AI on every connection.

### 6. 🧠 Self-documenting project context (`update_project_context`)
When an AI connects to a workspace with no notes yet, it can inspect the codebase and record the stack, localhost URL, database details, architecture and conventions. Notes are saved in `.omnidev_projects.json` and handed to the AI on every later connection.

### 7. 🚀 Asynchronous process manager with job IDs
- Every `run_command` call gets a tracking ID (`job-xxxxxxxx`).
- Long-running processes (`npm run dev`, `docker compose up`, …) stream stdout/stderr live into the app.
- One-click **Terminate Process** in the Live Inspector and the terminal.
- The AI checks progress or reads logs any time with `get_job_status` / `get_job_output`.

### 8. 🔍 Live activity & process inspector
Click any tool call or process to see its formatted JSON input, output logs (with Copy buttons), duration and timestamp.

### 9. 📁 Instant file watcher
Native recursive `fs.watch` with debouncing refreshes the Explorer the moment the AI (or anything else) creates, edits or deletes a file.

### 10. 🗄️ Database browser
Discovers SQLite files and MySQL/MariaDB databases for the active workspace. Browse tables, run SQL with history, view schema, export to CSV / JSON / Excel, and edit a cell inline (single primary key, original value unchanged). Read-only mode accepts a single `SELECT` and returns up to 5,000 rows. SQLite and MySQL backup / restore tools are included.

### 11. ↩️ Review, backups & checkpoints
- **Automatic backups**: every overwrite, surgical edit and delete snapshots the file to `.omnidev/backups/` first (`restore_backup`).
- **Checkpoints**: full workspace snapshots (minus vendor folders) you or the AI can take before a risky batch of changes and restore in one call. No Git needed.
- **Review**: every file changed by the built-in file tools is listed per session. Compare before/after, Accept, Undo one file or undo the whole session.

### 12. 🔐 Multi-tier security & sandbox model
See [Security & sandboxing](#-security--sandboxing-model).

### 13. 🧬 Reverse engineering & binary analysis
- **Private, self-contained tool environment (no admin).** One click on **Set up OmniDev environment** provisions a user-scope toolchain under `%LOCALAPPDATA%\OmniDev\env` (a private Scoop). Setup is idempotent and streams live `STEP` progress into the Jobs pane.
- **Reverse Engineering pane** with live installed / not-installed status and one-click install for radare2, Ghidra, YARA, jadx, APKTool, Frida, capa, FLOSS, UPX, Detect It Easy, ilspycmd, objdump, adb and prettier. Java-dependent tools pull a Temurin JDK 17 automatically.
- Built-in parsers (PE / ELF / Mach-O / WASM, entropy, imphash, crypto constants, `re_triage` one-shot report) need no external tools; power tools wrap radare2, Ghidra, capa, FLOSS and Frida, plus APK / JAR / .NET rebuild, repack, signing and binary patching.
- Ships an **OmniDev Reverse Engineering agent skill** you can install into Claude / Codex / Antigravity.

### 14. 🧩 Skills, plugins & agent skills
Custom JavaScript plugins become MCP tools with hot reload, and you can enable/disable the SKILL.md skills of Claude Code, Codex and Antigravity to save tokens. See [Custom Skills & Plugins](#-custom-skills--plugins).

### 15. 🔑 Encrypted secrets vault
Store API keys, DB passwords and tokens encrypted at rest with AES-256-GCM (`vault_set`, `vault_get`, `vault_list`, `vault_delete`) instead of as plaintext in project notes.

---

## 🖱️ Live screen sharing & desktop automation

> **Like Sky, but through MCP.** Apps such as Sky automate your computer by letting an AI look at the screen and act on it. OmniDev Studio brings that same idea to the **Model Context Protocol**: the `live_desktop` tool gives any MCP client a live view of your Windows desktop and lets it click, scroll and type for you, in the same chat where it already edits your code and runs your commands. *(OmniDev Studio is an independent project and is not affiliated with Sky.)*

**What the AI can do in a session**

| Action | What it does |
|---|---|
| `start` | Starts sharing after local consent and returns the first screenshot plus a session secret. |
| `frame` | Returns the latest screen image (refreshed continuously in the background). |
| `click` | Moves the cursor with a short glide to pixel `x, y` and clicks. An optional `target` waits up to about 2 s for a visible accessibility label to appear. |
| `scroll` | Sends mouse-wheel ticks at `x, y` (`delta` up to ±20, positive scrolls down). With a `target`, it scrolls in up to 12 steps until a matching accessible section shows (for example "contact form" also matches "contact us" and "get in touch"). |
| `type` | Types up to 512 characters of printable text into the focused field. |
| `key` | Press and release one key or chord, such as `Enter`, `Ctrl+A`, `Shift+Tab`, `Alt+Left` or `Ctrl+Shift+ArrowRight`. |
| `sequence` | Run up to 12 keyboard steps in one request and return one final screenshot. Each item in `inputs` must contain exactly one `key` or `text`. The combined text limit is 512 UTF-16 units. |
| `note` | Shows a click-through on-screen note (up to 200 characters) for four seconds, so the AI can tell you what it's doing. |
| `stop` | Ends the session and revokes access. |

For example, after verifying the focused field, select its contents, replace them, and move to the next field in one MCP call.

```json
{"action":"sequence","session":"<session>","inputs":[{"key":"Ctrl+A"},{"text":"Example"},{"key":"Tab"}]}
```

Use `key` with a single `key` string for individual shortcuts. Supported keys include letters, digits, F1–F12, arrows, Home, End, PageUp, PageDown, Insert, Delete, Backspace, Escape, Space, Enter and Tab. Modifiers are Ctrl, Alt and Shift. For literal punctuation and Unicode, use `text` with the `type` action.

Use a sequence only for predictable edits within one foreground window. The worker checks the foreground window before each step, but focus inside that window can change. A failed sequence may have applied some inputs. Inspect the state before retrying. Use separate calls when a shortcut opens a dialog, submits a form or requires visual confirmation.

Input actions return a post-action JPEG with dimensions, capture completion time, sequence number, and `workerMs` for local processing including image encoding and worker communication. Network and AI response times are separate. Request another frame if the app is still rendering.

**How it feels**
- A persistent PowerShell worker captures the primary display and reuses its buffers. Frames are JPEG quality 55 and refresh every 50 ms after an idle capture. Actions settle for 16 ms before the next capture.
- Real responsiveness also depends on your client, network, model turns, display resolution and how fast apps render.

**Consent and control**
- The first `start` shows a local approval dialog explaining what will be shared. Turn on **Settings → Allow desktop control without prompt** if you want to save that permission once.
- While sharing, a purple **Sharing** pill sits at the top center of the screen. Click it anywhere to stop immediately and revoke both reconnect keys.
- Sessions end after five minutes idle or 30 minutes total, and also on lock, suspend, display changes, access loss or server shutdown.
- Only the primary authenticated connection under unrestricted Studio access can use `live_desktop`. Scoped project keys and the standalone server do not expose it.
- Windows permissions still apply: elevated apps, secure desktops and protected content may block capture or input. No elevation or permission bypass is attempted.

**Privacy**
- This is live sharing, not recording. **No video, frame files or recordings are saved on disk.** Images are sent only inside MCP tool responses. The receiving AI client may keep the images and text it receives.
- Input goes to the real desktop and can affect other windows, so avoid using the mouse and keyboard at the same time as the AI. Moving the mouse during a glide cancels the action.

**For client developers**
1. Call `{"action":"start"}`. To survive a lost start response, send a random lowercase 64-hex `retryKey` with the first start and repeat it on retries. Treat both the retry key and the returned session secret as secrets.
2. Include `"session":"<secret>"` on every further call. Reconnect with the same session. A bare second start is refused. Responses include `expiresAt` (Unix ms). Send one action at a time and use physical primary-screen pixels from the latest image.
3. Example: `{"action":"scroll","session":"<secret>","x":600,"y":450,"delta":4,"target":"contact form","steps":6}`. Target matching uses UI Automation names, not OCR, so always inspect the returned image.

Run `node --test scripts/live-desktop-test.cjs` and `electron scripts/live-pill-test.cjs` for the synthetic tests.

**Browser automation too.** For web pages, the headless browser tools (`take_screenshot`, `get_page_text`, `get_page_console_errors`, `click_element`) let the AI open, read, check and click pages without touching your desktop.

---

## ⏰ Automation triggers

Open **Settings → Automation & Safety** to make a trigger that runs any registered MCP tool, with its parameters, automatically:

| Type | When it runs |
|---|---|
| **Cron** | On a five-field cron expression in local time, e.g. `0 9 * * 1-5` for 9 AM on weekdays. Runs while Studio is open with the same workspace selected. |
| **Interval** | Every N minutes. |
| **On file change** | When workspace files change (debounced 1.5 s, with a 30 s cooldown so a tool that edits files can't loop). |

Triggers can be enabled, disabled or removed at any time, are saved in `.omnidev/triggers.json`, and always run through the normal permission flow, so Smart and Manual modes still gate risky tools.

---

## 🧰 Developer Tools (Workbench)

Open **Workbench** from the title bar or the Developer tools icon above Settings.

| Group | Section | What you get |
|---|---|---|
| Workspace | **Project** | Overview card, quick actions, detected framework and a grid of npm scripts with run buttons. |
| Workspace | **Files** | Find, create, move, duplicate, archive and recycle files, with folder chips. ZIP actions up to 64 MB. |
| Workspace | **Search** | Find and replace across indexed UTF-8 files up to 1 MB. Replace makes backups first and stops at a conflict. |
| Workspace | **Source control** | Changes list with status badges, per-file stage, diff, commit box, fast-forward pull, push to upstream and commit timeline. |
| AI changes | **Activity** | Every tool call by session, time, client and duration, with filter tabs (up to 1,000 events). |
| AI changes | **Review** | Files the AI changed: compare, Accept or Undo, per file or per session (up to 300 entries, files up to 8 MB). |
| AI changes | **Recovery** | Older snapshots and checkpoints with a compare pane and one-click Restore. |
| AI changes | **MCP access** | Status, Pause, Emergency stop, protected paths, optional checkpoint before the first AI change, and expiring read-only or normal project keys shared by URL or QR. |
| Tools | **Terminal** | Tabbed shell sessions that keep their working directory. |
| Tools | **Utilities** | HTTP request / response client with Copy and Enter to send. |
| App | **Preferences** | Theme swatches, toggles, customizable keyboard shortcuts and layout reset. |
| App | **Welcome** | Three-step start guide. |

Shortcuts: <kbd>Ctrl</kbd>+<kbd>K</kbd> palette, <kbd>Ctrl</kbd>+<kbd>P</kbd> files, <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd> search, <kbd>Ctrl</kbd>+<kbd>B</kbd> sidebar, <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> focus mode, <kbd>Ctrl</kbd>+<kbd>`</kbd> shells, <kbd>Ctrl</kbd>+<kbd>S</kbd> save. More detail is in [WORKBENCH.md](WORKBENCH.md).

---

## 🚀 Getting Started

### Download
Get the latest Windows installer from [Releases](https://github.com/AdiKhanOfficial/OmniDev-Studio/releases) and run it.

### Run from source

**Prerequisites:** Node.js 18+, npm, Git.

```bash
git clone https://github.com/AdiKhanOfficial/OmniDev-Studio.git
cd OmniDev-Studio
npm install
npm start          # or: npm run dev
```

`npm run server-only` starts the MCP server without the desktop UI.

---

## 🔌 MCP connection

Open **Settings → MCP Tunnel**. Select **Local** and click Codex, Claude Code or Antigravity. OmniDev checks that the client is installed, updates its user config and switches to Local in the same step. Restart the client and open a workspace in OmniDev before using its tools. To copy the endpoint without configuring a client, save Local mode first.

For remote clients, select **ngrok**, enter your ngrok authtoken and save. When the tunnel connects, copy the HTTPS endpoint and follow the in-app instructions for ChatGPT, Claude or Gemini CLI. Treat the URL as a credential because it contains your MCP access token.

To give someone limited access, create an expiring project key in **Developer Tools → MCP access** instead of sharing the primary URL.

---

## 🛠️ Available MCP Tools (100+)

| Category | Tools |
|---|---|
| **Context** | `get_project_context`, `update_project_context` |
| **Filesystem** | `read_file`, `write_file`, `edit_file_replace`, `edit_file_multi`, `list_directory`, `search_code`, `delete_file`, `move_file`, `copy_file`, `get_file_info`, `compare_files`, `codebase_map`, `format_code`, `lint_code` |
| **Backups & checkpoints** | `list_backups`, `restore_backup`, `create_checkpoint`, `list_checkpoints`, `restore_checkpoint` |
| **Terminal & jobs** | `run_command`, `get_job_status`, `get_job_output`, `list_jobs`, `cancel_job`, `run_tests`, `package_manager` |
| **Git** | `git_status`, `git_diff`, `git_commit`, `git_log`, `git_branch` |
| **System** | `get_system_info`, `check_port`, `fetch_http`, `list_processes`, `kill_process`, `read_env`, `notify_user` |
| **Live desktop** | `live_desktop` (start, frame, click, scroll, type, key, sequence, note, stop) |
| **Browser** | `take_screenshot`, `get_page_text`, `get_page_console_errors`, `click_element` |
| **MySQL** | `mysql_query`, `mysql_databases`, `mysql_schema` |
| **SQLite** | `sqlite_query`, `sqlite_schema`, `sqlite_execute_script` |
| **Docker** | `docker_ps`, `docker_logs`, `docker_compose` |
| **Scaffolding** | `scaffold_dashboard`, `list_ui_templates` |
| **Vault** | `vault_set`, `vault_get`, `vault_list`, `vault_delete` |
| **Reverse engineering** | `re_triage`, `file_identify`, `strings_extract`, `floss_strings`, `hex_dump`, `hash_file`, `fuzzy_hash`, `entropy_analysis`, `pe_info`, `pe_imports`, `elf_info`, `elf_symbols`, `macho_info`, `wasm_info`, `checksec_binary`, `detect_packer`, `upx_unpack`, `find_crypto`, `find_pattern`, `extract_section`, `extract_urls`, `decode_payload`, `xor_bruteforce`, `yara_scan`, `capa_analyze`, `disassemble_bytes`, `run_r2`, `ghidra_decompile`, `frida_ps`, `frida_trace`, `unminify_js`, `install_re_tool` |
| **APK / JAR / .NET** | `apk_info`, `apk_decode`, `apk_rebuild`, `apk_sign`, `smali_patch`, `jadx_decompile`, `jar_extract`, `jar_rebuild`, `java_compile`, `dotnet_decompile`, `patch_binary` |

Plus any custom plugin tools you add. The live tool count is reported to the AI on every connection.

---

## 🧩 Custom Skills & Plugins

Drop a `.js` file in the `plugins/` folder (or click **＋ New skill** in the Skills pane to scaffold one). It is auto-discovered, hot-reloaded and exposed to the AI as a new MCP tool with no restart.

```js
module.exports = {
  name: 'deploy_staging',                   // required — snake_case tool name
  description: 'Deploy the app to staging', // required — the AI reads this
  handler: async (params, ctx) => {         // required — ctx.config = user settings
    return { ok: true };
  },

  // Optional manifest (shown in the Skills pane):
  version: '1.0.0',
  author: 'you',
  category: 'Deploy',
  isCritical: true,                         // require approval before each run
  inputSchema: { type: 'object', properties: { /* … */ } },
  configSchema: [                           // user-editable settings
    { key: 'api_base', label: 'API base URL', type: 'string', default: '' }
  ]
};
```

Each skill can be **enabled/disabled** and **configured** from the Skills pane; disabled skills are hidden from the AI. Per-skill config is passed to the handler as `ctx.config`.

**Agent skills.** The Skills pane also lists the SKILL.md skills of Claude Code, Codex and Antigravity. Disabling one parks it in a `.omnidev-disabled-skills` folder so the agent stops loading it (and stops spending tokens on its description); nothing is deleted. **Settings → Custom Skills & Plugins** installs bundled OmniDev skills (such as reverse engineering) into a connected agent.

---

## 🔐 Security & sandboxing model

- **Secret path-based token:** only a client with your unique URL (`/mcp/sec_...`) can reach the server. Probes to `/` or other paths get `403 Forbidden`.
- **Scoped project keys:** expiring keys (1 to 365 days) in read-only or normal mode, shareable by URL or QR, revocable any time, with their own activity labels.
- **Directory jailing:** tools are locked inside the active workspace; parent paths (`../`) are blocked unless allowed in settings.
- **Permission engine:**
  - **Smart Protection (recommended):** safe reads auto-approved; shell commands and file changes ask first, with a sound and an inline red/green diff preview.
  - **Full Autonomous:** no prompts.
  - **Strict Manual:** every action asks.
  - **Per-tool matrix** (Default / Auto / Ask / Deny) in the Tools & Permissions pane overrides the global mode.
- **Pause and Emergency stop** in MCP access: Pause blocks new tool calls; Emergency stop also rejects pending approvals and tries to cancel tracked jobs and shells.
- **Protected paths** limit the MCP tool set to direct file operations.
- **Live desktop consent:** local approval (or your saved setting), the always-visible Sharing pill, automatic timeouts and no recordings on disk.
- **Audit log:** every tool call is written to `.omnidev/audit.log` (success/failure and duration) and shown in Audit History.

These controls do not isolate an untrusted project or plugin, so only open workspaces and connect clients you trust.

---

## ⚙️ Configuration & Storage

In development these live in the working directory; installed builds use Electron's per-user data folder.
- `.omnidev_settings.json`: tunnel settings, ngrok authtoken, static domain, secret token, permission mode, theme, per-tool permission matrix and desktop-control setting.
- `.omnidev_projects.json`: workspace paths, names, tech-stack tags and developer notes.
- `.omnidev/plugins.json`: disabled skills and per-skill config.
- `.omnidev/triggers.json`: automation triggers.
- `.omnidev/audit.log`: append-only JSONL audit trail.
- `.omnidev/backups/` and `.omnidev/checkpoints/`: file snapshots and workspace checkpoints.
- `.omnidev/vault.key`: the local key for the encrypted vault.
- `%LOCALAPPDATA%\OmniDev\env`: the private reverse-engineering toolchain.

---

## 📦 Building the Desktop Executable

Run these on Windows after `npm ci`:

```bash
npm run build           # Windows setup installer (also npm run build:win)
npm run build:portable  # Standalone portable Windows executable
npm run build:obfuscated  # Obfuscated build (light / medium / high variants)
```

Builds go to `dist/` and use the installed Electron runtime for the build machine's architecture. The setup wizard lets you choose the install folder and creates Start menu and desktop shortcuts. Installed builds can start with Windows and check GitHub releases for updates (download asks first).

Electron Builder fetches its Windows packaging tools on the first build. For an offline build with an existing NSIS toolchain, set `ELECTRON_BUILDER_NSIS_DIR` and `ELECTRON_BUILDER_NSIS_RESOURCES_DIR`.

## 🧪 Tests

```bash
npm run test:studio                          # file, Git, SQLite, local MCP and hidden-window render tests
npm run test:maria                           # MariaDB tests (needs MariaDB utilities on PATH)
node --test scripts/live-desktop-test.cjs    # live desktop (synthetic)
electron scripts/live-pill-test.cjs          # Sharing pill
```

---

## 📄 License

This project is licensed under the **MIT License**. See the [LICENSE](LICENSE) file for details.
