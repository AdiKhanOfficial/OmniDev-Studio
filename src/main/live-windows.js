const indicator = `<!doctype html><html lang="en"><meta charset="utf-8">
<style>
body{margin:0;background:transparent;user-select:none}
button{position:absolute;inset:4px 10px 12px;display:flex;align-items:center;gap:9px;border:1px solid #423b80;border-radius:24px;padding:0 6px 0 13px;background:linear-gradient(#5c559f,#514990);box-shadow:0 4px 9px #17104840;color:white;font:600 13px "Segoe UI";cursor:pointer}
button:hover{background:#453d82}
span{display:flex;gap:2px;align-items:center;margin-left:auto}
i{width:2px;height:9px;background:white;border-radius:2px;animation:flow 1s ease-in-out infinite alternate}
i:nth-child(2){animation-delay:-.6s}i:nth-child(3){animation-delay:-.3s}i:last-child{animation-delay:-.8s}
@keyframes flow{from{transform:scaleY(.55)}to{transform:scaleY(1.25)}}
@media(prefers-reduced-motion:reduce){i{animation:none}}
b{display:grid;place-items:center;width:25px;height:25px;border-radius:50%;background:white}
b:before{content:"";width:10px;height:10px;border-radius:2px;background:#282340}
button:hover b:before{background:#bc2646}
</style><button title="Stop sharing and control" aria-label="Stop sharing and control" onclick="window.close()">
<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="white" stroke-width="1.6" stroke-linecap="round"><path d="M8 15H4Q2 15 2 13V5Q2 3 4 3H16Q18 3 18 5V9M6 18H10"/><path fill="white" stroke="none" d="M10 8L19 13L15 14L13 18Z"/></svg>Sharing<span aria-hidden="true"><i></i><i></i><i></i><i></i></span><b></b></button>`;
function showNote(Window, bounds, text) {
  const win = new Window({
    x: bounds.width - 340,
    y: 90,
    width: 320,
    height: 165,
    frame: false,
    show: false,
    focusable: false,
    skipTaskbar: true,
    resizable: false,
    backgroundColor: "#fff2ab",
    webPreferences: {
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true,
    },
  });
  win.setIgnoreMouseEvents(true);
  win.setAlwaysOnTop(true, "floating");
  const safe = text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
  win
    .loadURL(
      "data:text/html;charset=utf-8," +
        encodeURIComponent(
          '<body style="font:16px Segoe UI;margin:14px;overflow-wrap:anywhere;overflow:hidden"><b>AI message</b><br>' +
            safe,
        ),
    )
    .then(
      () => {
        if (!win.isDestroyed()) win.showInactive();
      },
      () => win.destroy(),
    );
  const timer = setTimeout(() => win.destroy(), 4000);
  win.once("closed", () => clearTimeout(timer));
  return win;
}
function compile() {
  const fs = require("fs");
  const path = require("path");
  const cp = require("child_process");
  const src = path.join(__dirname, "live-worker.cs");
  const { app } = require("electron");
  const dir = app.isPackaged ? app.getPath("userData") : __dirname;
  const exe = path.join(dir, "live-worker.exe");
  try {
    const srcStat = fs.statSync(src);
    const exeStat = fs.statSync(exe);
    if (exeStat.mtimeMs > srcStat.mtimeMs) return exe;
  } catch {}
  const csc = path.join(
    process.env.SystemRoot,
    "Microsoft.NET/Framework64/v4.0.30319/csc.exe",
  );
  const ref = path.join(
    process.env["ProgramFiles(x86)"] || "C:\\Program Files (x86)",
    "Reference Assemblies/Microsoft/Framework/.NETFramework/v4.0",
  );
  const result = cp.spawnSync(
    csc,
    [
      "/nologo",
      "/optimize+",
      "/platform:x64",
      "/target:exe",
      "/out:" + exe,
      "/r:System.Drawing.dll",
      "/r:" + path.join(ref, "UIAutomationClient.dll"),
      "/r:" + path.join(ref, "UIAutomationTypes.dll"),
      "/r:" + path.join(ref, "WindowsBase.dll"),
      src,
    ],
    { timeout: 30000, windowsHide: true },
  );
  if (result.status !== 0)
    throw Error(
      "Failed to compile live worker: " +
        ((result.stderr && result.stderr.toString()) || "exit " + result.status),
    );
  return exe;
}

async function open(stop, active) {
  const {
    BrowserWindow,
    dialog,
    powerMonitor,
    app,
    screen,
  } = require("electron");
  const autoAllow = require("./settings").get().allowDesktopControl;
  if (!autoAllow) {
    const result = await dialog.showMessageBox({
      type: "warning",
      title: "OmniDev Studio",
      message: "Allow the primary MCP client to see and control your desktop?",
      detail:
        "Shares continuous primary screen images, reads foreground accessibility labels and allows clicks, scrolling, typing, keyboard shortcuts, short key sequences and AI notes. Sensitive content may reach a remote client. This client may reconnect without another prompt while Sharing is visible. Click the purple Sharing pill to stop and revoke access. Ends after 5 minutes idle or 30 minutes total.\n\nTip: Enable 'Allow desktop control' in Settings to skip this prompt.",
      buttons: ["Deny", "Allow sharing and control"],
      defaultId: 0,
      cancelId: 0,
    });
    if (result.response !== 1 || !active())
      throw Error("Desktop access denied or expired");
  }
  if (!active()) throw Error("Desktop access expired");
  const bounds = screen.getPrimaryDisplay().bounds;
  const bar = new BrowserWindow({
    width: 208,
    height: 54,
    x: bounds.x + Math.round((bounds.width - 208) / 2),
    y: bounds.y + 10,
    transparent: true,
    hasShadow: false,
    frame: false,
    resizable: false,
    show: false,
    skipTaskbar: true,
    backgroundColor: "#00000000",
    webPreferences: {
      sandbox: true,
      nodeIntegration: false,
      contextIsolation: true,
    },
  });
  let note,
    child,
    pending,
    closed = false;
  const events = [
    [app, "before-quit"],
    [powerMonitor, "lock-screen"],
    [powerMonitor, "suspend"],
    [screen, "display-metrics-changed"],
  ];
  function close() {
    if (closed) return;
    closed = true;
    for (const [obj, name] of events) obj.removeListener(name, end);
    child?.kill();
    pending?.reject(Error("Desktop worker stopped"));
    clearTimeout(pending?.timer);
    note?.destroy();
    bar.destroy();
  }
  function end() {
    close();
    stop();
  }
  try {
    for (const [obj, name] of events) obj.once(name, end);
    bar.once("closed", end);
    bar.once("hide", end);
    bar.webContents.once("render-process-gone", end);
    bar.setAlwaysOnTop(true, "screen-saver");
    await bar.loadURL("data:text/html," + encodeURIComponent(indicator));
    if (!active() || closed) throw Error("Session cancelled");
    bar.showInactive();
    if (!bar.isVisible()) throw Error("Indicator unavailable");

    let exe;
    try {
      exe = compile();
    } catch (compileErr) {
      // Fallback to PowerShell if compilation fails
      return openLegacy(stop, active, bar, bounds, events, close, end);
    }

    child = require("child_process").spawn(exe, [], {
      windowsHide: true,
      stdio: ["pipe", "pipe", "ignore"],
    });
    child.on("error", end).once("exit", end);
    child.stdin.on("error", end);

    // Binary protocol reader
    let buf = Buffer.alloc(0);
    child.stdout.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      while (buf.length >= 13 && pending) {
        const w = buf.readUInt32LE(0);
        const h = buf.readUInt32LE(4);
        const found = buf[8] !== 0;
        const len = buf.readUInt32LE(9);
        if (buf.length < 13 + len) break;
        const data = buf.toString("base64", 13, 13 + len);
        buf = buf.subarray(13 + len);
        if (!(w > 0 && h > 0 && len > 0)) { end(); return; }
        clearTimeout(pending.timer);
        pending.resolve({ width: w, height: h, found, data });
        pending = null;
      }
    });

    return {
      close,
      note(text) {
        note?.destroy();
        note = showNote(BrowserWindow, bounds, text);
      },
      run(cmd) {
        if (closed || pending || !bar.isVisible())
          throw Error("Desktop unavailable");
        return new Promise((resolve, reject) => {
          pending = { resolve, reject, timer: setTimeout(end, 8000) };
          child.stdin.write(
            Buffer.from(JSON.stringify(cmd)).toString("base64") + "\n",
          );
        });
      },
    };
  } catch (e) {
    close();
    throw e;
  }
}

function openLegacy(stop, active, bar, bounds, events, close, end) {
  let note, child, pending;
  const script = require("fs").readFileSync(
    require("path").join(__dirname, "live-input.ps1"),
    "utf8",
  );
  child = require("child_process").spawn(
    require("path").join(
      process.env.SystemRoot,
      "System32/WindowsPowerShell/v1.0/powershell.exe",
    ),
    [
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
      Buffer.from(script, "utf16le").toString("base64"),
    ],
    { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] },
  );
  child.on("error", end).once("exit", end);
  child.stdin.on("error", end);
  require("readline")
    .createInterface({ input: child.stdout })
    .on("line", (line) => {
      const [w, h, found, data] = line.split(" ");
      if (!pending || !data?.startsWith("/9j/") || !(+w > 0 && +h > 0))
        return end();
      clearTimeout(pending.timer);
      pending.resolve({
        width: +w,
        height: +h,
        found: found === "True",
        data,
      });
      pending = null;
    });
  return {
    close,
    note(text) {
      note?.destroy();
      note = showNote(require("electron").BrowserWindow, bounds, text);
    },
    run(cmd) {
      if (!child || pending || !bar.isVisible())
        throw Error("Desktop unavailable");
      return new Promise((resolve, reject) => {
        pending = { resolve, reject, timer: setTimeout(end, 6000) };
        child.stdin.write(
          Buffer.from(JSON.stringify(cmd)).toString("base64") + "\n",
        );
      });
    },
  };
}
module.exports = { open, showNote, indicator };
