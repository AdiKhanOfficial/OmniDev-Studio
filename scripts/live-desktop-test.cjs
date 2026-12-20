const test = require("node:test");
const assert = require("node:assert/strict");
const { manager, command } = require("../src/main/live-desktop");
const { showNote } = require("../src/main/live-windows");
const delay = (ms) => new Promise((r) => setTimeout(r, ms));
test("consent, isolation, continuous frames, feedback, revocation", async (t) => {
  let allowed = true,
    closed = 0,
    opens = 0,
    notes = [],
    calls = [];
  const m = manager(async () => {
    opens++;
    return {
      note: (x) => notes.push(x),
      close: () => closed++,
      run: async (c) => ({
        width: 800,
        height: 600,
        data: String(calls.push(c)),
      }),
    };
  });
  t.after(() => m.close());
  let session;
  const call = (action, extra = {}) =>
    m.call("a", { session, action, ...extra }, () => allowed);
  const start = await call("start");
  session = JSON.parse(start.content[0].text).session;
  assert.equal(JSON.parse((await call("start")).content[0].text).resumed, true);
  await assert.rejects(call("frame", { session: "bad" }));
  await assert.rejects(m.call("b", { action: "frame", session }, () => true));
  await assert.rejects(call("click", { x: 800, y: 0 }));
  await delay(180);
  assert.ok(calls.length >= 2);
  await call("note", { text: "hello" });
  assert.deepEqual(notes, ["hello"]);
  await call("scroll", { x: 1, y: 2, target: "contact form" });
  assert.equal(calls.at(-1).steps, 6);
  await call("type", { text: "Hi" });
  const now = performance.now();
  for (let i = 0; i < 1000; i++) {
    const result = await call("click", { x: 10, y: 10 });
    assert.equal(result.content[1].data, String(calls.length));
  }
  t.diagnostic(
    "1000 mocked clicks with feedback in " +
      (performance.now() - now).toFixed(1) +
      " ms, opens " +
      opens,
  );
  assert.equal(opens, 1);
  allowed = false;
  await delay(300);
  assert.equal(closed, 1);
});
test("deny and stop", async () => {
  let closed = false;
  const denied = manager(async () => {
    throw Error("denied");
  });
  await assert.rejects(
    denied.call("x", { action: "start" }, () => true),
    /denied/,
  );
  const m = manager(async () => ({
    close() {
      closed = true;
    },
    run: async () => ({ data: "frame" }),
  }));
  const { session } = JSON.parse(
    (await m.call("x", { action: "start" }, () => true)).content[0].text,
  );
  await m.call("x", { action: "stop", session }, () => true);
  assert.ok(closed);
  assert.throws(() =>
    command(
      { action: "scroll", steps: 13, x: 0, y: 0 },
      { width: 1, height: 1 },
    ),
  );
});
test("note is inert, click through and expires", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  class Window extends require("events") {
    constructor(opts) {
      super();
      assert.equal(opts.focusable, false);
    }
    setIgnoreMouseEvents(v) {
      assert.equal(v, true);
    }
    setAlwaysOnTop() {}
    async loadURL(url) {
      assert.match(decodeURIComponent(url), /&lt;script&gt;/);
    }
    showInactive() {
      this.shown = true;
    }
    isDestroyed() {
      return this.closed;
    }
    destroy() {
      this.closed = true;
      this.emit("closed");
    }
  }
  const w = showNote(Window, { width: 900 }, "<script>");
  await Promise.resolve();
  assert.ok(w.shown);
  t.mock.timers.tick(4000);
  assert.ok(w.closed);
});
test(
  "Windows worker protocol with synthetic pixels and stubbed native calls",
  { skip: process.platform !== "win32" },
  () => {
    const source = require("fs").readFileSync(
      require.resolve("../src/main/live-input.ps1"),
      "utf8",
    );
    const fake = source
      .replace(
        /.*DllImport.*SetProcessDPIAware.*/,
        "public static bool SetProcessDPIAware(){return true;}",
      )
      .replace(
        /.*DllImport.*GetSystemMetrics.*/,
        "public static int GetSystemMetrics(int n){return n==0?1280:720;}",
      )
      .replace(
        /.*DllImport.*SetCursorPos.*/,
        "static Point pos;static int moves;public static bool SetCursorPos(int x,int y){if(x<pos.x && y!=2)throw new Exception();pos.x=x;pos.y=y;moves++;return true;}",
      )
      .replace(
        /.*DllImport.*GetCursorPos.*/,
        "public static bool GetCursorPos(out Point p){p=pos;return true;}",
      )
      .replace(/.*DllImport.*GetForegroundWindow.*/, "")
      .replace(
        /.*DllImport.*SendInput.*/,
        'static uint SendInput(uint n,Input[] inputs,int size){if(n==2 && (moves<4 || pos.x!=900 || pos.y!=600)) throw new Exception();if(size!=40 || Marshal.OffsetOf(typeof(Input),"mouseFlags").ToInt32()!=20 || Marshal.OffsetOf(typeof(Input),"scan").ToInt32()!=10)throw new Exception();return n;}',
      )
      .replace(
        /function Visible[\s\S]*?while\(\$line=/,
        "function Visible($target){return $i -eq 2}\nwhile($line=",
      )
      .replace(/.*CopyFromScreen.*/, "$g.Clear([Drawing.Color]::Blue)");
    assert.doesNotMatch(
      fake,
      /DllImport|CopyFromScreen|AutomationElement|user32/i,
    );
    const input =
      [
        { action: "frame" },
        { action: "click", x: 900, y: 600 },
        { action: "type", text: "abc" },
        {
          action: "scroll",
          x: 2,
          y: 2,
          steps: 4,
          delta: 2,
          target: "contact form",
        },
      ]
        .map((c) => Buffer.from(JSON.stringify(c)).toString("base64"))
        .join("\n") + "\n";
    const r = require("child_process").spawnSync(
      "powershell.exe",
      [
        "-NoProfile",
        "-NonInteractive",
        "-EncodedCommand",
        Buffer.from(fake, "utf16le").toString("base64"),
      ],
      { input, encoding: "utf8", windowsHide: true, timeout: 15000 },
    );
    assert.equal(r.status, 0, r.stderr.slice(0, 700));
    const frames = r.stdout.trim().split(/\r?\n/);
    assert.equal(frames.length, 4);
    assert.ok(frames[3].startsWith("1280 720 True /9j/"));
  },
);

test("same client can recover pending and accepted starts, local Stop revokes", async (t) => {
  let prompts = 0,
    stop,
    approve;
  const m = manager(async (end) => {
    stop = end;
    prompts++;
    if (prompts === 1) await new Promise((resolve) => (approve = resolve));
    return { close() {}, run: async () => ({ data: "fixture" }) };
  });
  t.after(() => m.close());
  const retryKey = "a".repeat(64);
  const start = (key = retryKey, owner = "client") =>
    m
      .call(owner, { action: "start", retryKey: key }, () => true)
      .then((r) => JSON.parse(r.content[0].text));
  const one = start(),
    two = start();
  approve();
  const [first, retry] = await Promise.all([one, two]);
  assert.equal(first.session, retry.session);
  assert.equal(retry.resumed, true);
  assert.equal((await start()).session, first.session);
  await assert.rejects(start("b".repeat(64)));
  await assert.rejects(start(retryKey, "other"));
  assert.equal(prompts, 1);
  stop();
  await assert.rejects(
    m.call("client", { action: "start", session: first.session }, () => true),
  );
  assert.notEqual((await start()).session, first.session);
  assert.equal(prompts, 2);
});
test("idle and absolute deadlines cannot be extended by reconnecting", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 1000 });
  let closed = 0;
  const m = manager(async () => ({
    close() {
      closed++;
    },
    run: async () => ({ data: "fixture" }),
  }));
  t.after(() => m.close());
  const call = (session) =>
    m
      .call("client", { action: "start", session }, () => true)
      .then((r) => JSON.parse(r.content[0].text));
  const first = await call();
  t.mock.timers.setTime(301000);
  await assert.rejects(call(first.session));
  const second = await call();
  for (let i = 1; i <= 8; i++) {
    t.mock.timers.setTime(301000 + i * 200000);
    assert.equal((await call(second.session)).expiresAt, second.expiresAt);
  }
  t.mock.timers.setTime(second.expiresAt);
  await assert.rejects(call(second.session));
  assert.equal(closed, 2);
});
