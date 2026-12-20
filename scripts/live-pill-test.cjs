const { app, BrowserWindow } = require("electron");
const { indicator } = require("../src/main/live-windows");
const assert = require("node:assert/strict");
app.setPath(
  "userData",
  require("fs").mkdtempSync(
    require("path").join(require("os").tmpdir(), "studio-pill-"),
  ),
);
app
  .whenReady()
  .then(async () => {
    const w = new BrowserWindow({
      show: false,
      width: 208,
      height: 54,
      transparent: true,
      frame: false,
      webPreferences: { sandbox: true, offscreen: true },
    });
    await w.loadURL("data:text/html," + encodeURIComponent(indicator));
    const metrics = await w.webContents.executeJavaScript(`(()=>{
 const btn=document.querySelector('button'),stop=btn.querySelector('b').getBoundingClientRect()
 return [btn.innerText.trim(),btn.querySelectorAll('i').length,btn.scrollWidth<=btn.clientWidth,stop.width,stop.right<=innerWidth,btn.getAttribute('aria-label')]
 })()`);
    assert.deepEqual(metrics, [
      "Sharing",
      4,
      true,
      25,
      true,
      "Stop sharing and control",
    ]);
    const closed = require("events").once(w, "closed");
    await w.webContents.executeJavaScript(
      'setTimeout(()=>document.querySelector("b").click(),0);true',
    );
    await closed;
    console.log("PASS hidden sharing pill layout and Stop", metrics);
    app.exit(0);
  })
  .catch((e) => {
    console.error(e.message);
    app.exit(1);
  });
setTimeout(() => app.exit(1), 10000);
