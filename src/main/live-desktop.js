const { randomBytes } = require("crypto");
const actions = [
  "start",
  "frame",
  "scroll",
  "click",
  "type",
  "key",
  "sequence",
  "note",
  "stop",
];
const schema = {
  name: "live_desktop",
  description:
    "Windows primary display. Start once with local consent. Reuse session for all calls including start on reconnect. Optional random 64-hex retryKey on first start and retries recovers lost start responses. Stop revokes. Click target waits locally for a visible label up to 2s. Pixel x,y for click/scroll. delta wheel ticks positive down. Optional target accessible section name or contact form (heuristic, verify image), steps max 12. Type text into focused field. key sends a chord (key: Ctrl+Shift+Tab, Enter, ArrowDown, F5). sequence sends 1-12 ordered {key} or {text} items in inputs with one final image. Use only for predictable same-window edits. Never blindly retry inputs. Note shows text for four seconds. Stop when done.",
  inputSchema: {
    type: "object",
    required: ["action"],
    properties: {
      action: { type: "string", enum: actions },
      session: { type: "string" },
      retryKey: { type: "string", pattern: "^[a-f0-9]{64}$" },
      x: { type: "integer" },
      y: { type: "integer" },
      delta: { type: "integer" },
      steps: { type: "integer" },
      target: { type: "string" },
      text: { type: "string" },
      key: { type: "string", maxLength: 48 },
      inputs: {
        type: "array",
        minItems: 1,
        maxItems: 12,
        items: {
          type: "object",
          additionalProperties: false,
          properties: {
            key: { type: "string", maxLength: 48 },
            text: { type: "string", maxLength: 512 },
          },
        },
      },
    },
  },
};
const check = (ok) => {
  if (!ok) throw Error("Invalid live desktop request or inactive session");
};
const modifiers = new Map([
  ["CTRL", 17],
  ["CONTROL", 17],
  ["SHIFT", 16],
  ["ALT", 18],
]);
const virtualKeys = new Map(
  Object.entries({
    Backspace: 8,
    Tab: 9,
    Enter: 13,
    Return: 13,
    Escape: 27,
    Esc: 27,
    Space: 32,
    PageUp: 33,
    PageDown: 34,
    End: 35,
    Home: 36,
    Left: 37,
    Up: 38,
    Right: 39,
    Down: 40,
    Insert: 45,
    Delete: 46,
    Del: 46,
    Plus: 187,
    Minus: 189,
    Comma: 188,
    Period: 190,
    Slash: 191,
  }).map(([name, value]) => [name.toUpperCase(), value]),
);
function chord(key) {
  check(typeof key === "string" && key.length <= 48);
  const parts = key
    .toUpperCase()
    .split("+")
    .map((p) => p.trim());
  const name = parts.pop().replace(/^ARROW(?=LEFT$|UP$|RIGHT$|DOWN$)/, "");
  const vk = /^[A-Z0-9]$/.test(name)
    ? name.charCodeAt(0)
    : /^F([1-9]|1[0-2])$/.test(name)
      ? 111 + Number(name.slice(1))
      : virtualKeys.get(name);
  const mods = parts.map((m) => modifiers.get(m));
  check(vk && mods.every(Boolean) && new Set(mods).size === mods.length);
  return [...mods, vk];
}
function command(a, f) {
  const { action, x, y, text, target, delta = 4, steps = 6 } = a;
  const { width, height } = f;
  if (action === "key") return { action, keys: chord(a.key) };
  if (action === "sequence") {
    check(
      Array.isArray(a.inputs) && a.inputs.length > 0 && a.inputs.length <= 12,
    );
    let length = 0;
    const inputs = a.inputs.map((item) => {
      check(item && typeof item === "object" && Object.keys(item).length === 1);
      if (Object.hasOwn(item, "key")) return { keys: chord(item.key) };
      const { text } = command({ action: "type", text: item.text }, f);
      length += text.length;
      check(length <= 512);
      return { text };
    });
    return { action, inputs };
  }
  if (action === "frame") return { action };
  if (action === "type" || action === "note") {
    check(
      typeof text === "string" &&
        text.length > 0 &&
        text.length <= (action === "note" ? 200 : 512) &&
        !/[\x00-\x1f\x7f]/.test(text),
    );
    return { action, text };
  }
  check(
    ["click", "scroll"].includes(action) &&
      Number.isInteger(x) &&
      Number.isInteger(y) &&
      x >= 0 &&
      x < width &&
      y >= 0 &&
      y < height,
  );
  if (target !== undefined)
    check(typeof target === "string" && target.trim() && target.length <= 100);
  if (action === "click") return { action, x, y, width, height, target };
  check(
    Number.isInteger(delta) &&
      delta !== 0 &&
      Math.abs(delta) <= 20 &&
      Number.isInteger(steps) &&
      steps >= 1 &&
      steps <= 12,
  );

  return {
    action,
    x,
    y,
    width,
    height,
    delta,
    steps: target ? steps : 1,
    target,
  };
}
function manager(open) {
  let current;
  function close(s = current) {
    if (!s || s !== current) return;
    current = null;
    clearInterval(s.watch);
    clearTimeout(s.timer);
    s.io?.close();
    s.frame = null;
  }
  async function call(owner, a, valid) {
    check(owner && valid());
    let s = current;
    const start = a.action === "start";

    if (
      s &&
      (!s.valid() || Date.now() >= s.expires || Date.now() - s.last >= 300000)
    ) {
      close(s);
      s = null;
    }
    const fresh = start && !s;
    if (fresh) {
      check(
        !a.session &&
          (a.retryKey === undefined ||
            (typeof a.retryKey === "string" &&
              /^[a-f0-9]{64}$/.test(a.retryKey))),
      );

      current = s = {
        owner,
        valid,
        retryKey: a.retryKey,
        id: randomBytes(24).toString("hex"),
        expires: Date.now() + 1800000,
        last: Date.now(),
      };
    } else {
      check(
        s &&
          s.owner === owner &&
          (a.session === s.id ||
            (start && s.retryKey && s.retryKey === a.retryKey)),
      );
      if (a.action === "stop") {
        close();
        return { content: [{ type: "text", text: "Stopped" }] };
      }
      if (start && s.opening) await s.opening;
      check(s === current && !s.busy);
    }
    const cmd = start ? { action: "frame" } : command(a, s.frame);
    s.busy = true;
    s.last = Date.now();
    const active = () =>
      current === s &&
      s.valid() &&
      (s.valid === valid || valid()) &&
      Date.now() < s.expires &&
      Date.now() - s.last < 300000;
    const stop = () => close(s);
    async function capture(c) {
      check(active());
      const begin = performance.now();
      const f = await s.io.run(c);
      const workerMs = Math.round(performance.now() - begin);
      check(active());
      s.frame = {
        ...f,
        workerMs,
        at: Date.now(),
        seq: (s.frame?.seq || 0) + 1,
      };
    }
    function tick() {
      if (current !== s) return;
      s.timer = setTimeout(() => {
        if (s.busy) return;
        s.pending = capture({ action: "frame" }).then(tick, stop);
      }, 50);
    }
    try {
      if (fresh) {
        s.opening = new Promise((resolve) => (s.ready = resolve));
        s.watch = setInterval(() => {
          try {
            if (!active()) stop();
          } catch {
            stop();
          }
        }, 250);
        s.io = await open(stop, active);
        if (!active()) {
          s.io.close();
          throw Error("Session expired");
        }
      }
      if (s.pending) await s.pending;
      clearTimeout(s.timer);
      check(active());
      if (cmd.action === "note") s.io.note(cmd.text);
      else if (
        cmd.action !== "frame" ||
        !s.frame ||
        Date.now() - s.frame.at > 60
      )
        await capture(cmd);
      const { data, ...meta } = s.frame;
      tick();
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify({
              ...meta,
              session: start ? s.id : undefined,
              expiresAt: s.expires,
              resumed: start ? !fresh : undefined,
            }),
          },
          { type: "image", mimeType: "image/jpeg", data },
        ],
      };
    } catch (e) {
      stop();
      throw e;
    } finally {
      s.busy = false;
      if (fresh) {
        s.ready();
        s.opening = null;
        s.ready = null;
      }
    }
  }
  return { call, close };
}
module.exports = {
  schema,
  manager,
  command,
  live: manager((...args) => require("./live-windows").open(...args)),
};
