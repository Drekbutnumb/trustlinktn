import { Terminal } from "/vendor/xterm/xterm.mjs";
import { FitAddon } from "/vendor/xterm/addon-fit.mjs";

let root = null;
let ctx = null;
let strip = null;
let area = null;
let plus = null;
let token = "";
let activeId = null;
let observer = null;
const tabs = new Map();

function addAsset(tag, attrs) {
  if (document.head.querySelector(`[data-console="${attrs["data-console"]}"]`)) return;
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  document.head.appendChild(node);
}

function cssVar(name, fallback) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

function theme() {
  return {
    background: cssVar("--bg", "#0a0c10"),
    foreground: cssVar("--text", "#f5f7fa"),
    cursor: cssVar("--red", "#e70013"),
    selectionBackground: "rgba(255, 255, 255, 0.28)",
  };
}

function sizeArea() {
  if (!area) return;
  const top = area.getBoundingClientRect().top;
  area.style.height = `${Math.max(160, Math.floor(window.innerHeight - top - 16))}px`;
}

function send(tab, msg) {
  if (tab.ws && tab.ws.readyState === WebSocket.OPEN) tab.ws.send(JSON.stringify(msg));
}

function fitTab(tab) {
  if (!tab || tab.id !== activeId || !tab.box.offsetParent) return;
  try {
    tab.fit.fit();
  } catch (e) {
    return;
  }
  send(tab, { type: "resize", rows: tab.term.rows, cols: tab.term.cols });
}

function renderStrip() {
  const kids = [];
  for (const tab of tabs.values()) {
    const cls = `console-tab${tab.id === activeId ? " active" : ""}${tab.alive ? "" : " ended"}`;
    kids.push(
      ctx.el(
        "div",
        { class: cls },
        ctx.el("button", { class: "console-tab-name", text: tab.title, onclick: () => activate(tab.id) }),
        ctx.el("button", {
          class: "console-tab-close",
          text: "×",
          title: ctx.t("Fermer", "Close"),
          onclick: () => closeTab(tab.id),
        }),
      ),
    );
  }
  kids.push(plus);
  strip.replaceChildren(...kids);
}

function activate(id) {
  activeId = id;
  for (const tab of tabs.values()) tab.box.classList.toggle("console-hidden", tab.id !== id);
  renderStrip();
  const tab = tabs.get(id);
  if (tab) {
    requestAnimationFrame(() => {
      fitTab(tab);
      tab.term.focus();
    });
  }
}

function connect(tab) {
  const ws = new WebSocket(`ws://${location.host}/api/console/ws?id=${encodeURIComponent(tab.id)}&t=${encodeURIComponent(token)}`);
  ws.binaryType = "arraybuffer";
  tab.ws = ws;
  ws.onopen = () => fitTab(tab);
  ws.onmessage = (ev) => {
    if (typeof ev.data === "string") {
      let msg = null;
      try {
        msg = JSON.parse(ev.data);
      } catch (e) {
        return;
      }
      if (msg && msg.type === "exit") {
        tab.alive = false;
        tab.term.write(`\r\n\x1b[2m${ctx.t("[terminé]", "[ended]")}\x1b[0m\r\n`);
        renderStrip();
      }
      return;
    }
    tab.term.write(new Uint8Array(ev.data));
  };
  ws.onclose = () => {
    if (tab.ws !== ws || !tab.alive || tab.closing) return;
    if (tab.retried) return;
    tab.retried = true;
    setTimeout(() => {
      if (tabs.get(tab.id) === tab && tab.alive && !tab.closing) connect(tab);
    }, 1000);
  };
}

function addTab(id, title, alive) {
  if (tabs.has(id)) return tabs.get(id);
  const box = ctx.el("div", { class: "console-term console-hidden" });
  area.appendChild(box);
  const term = new Terminal({
    fontFamily: cssVar("--font-mono", "JetBrains Mono, monospace"),
    fontSize: 14,
    cursorBlink: true,
    scrollback: 5000,
    theme: theme(),
    allowProposedApi: false,
  });
  const fit = new FitAddon();
  term.loadAddon(fit);
  term.open(box);
  const tab = { id, title, alive, box, term, fit, ws: null, closing: false, retried: false };
  term.onData((d) => send(tab, { type: "input", data: d }));
  term.attachCustomKeyEventHandler((ev) => {
    if (ev.type !== "keydown" || !ev.ctrlKey || !ev.shiftKey) return true;
    if (ev.code === "KeyC") {
      const sel = term.getSelection();
      if (sel && navigator.clipboard) navigator.clipboard.writeText(sel).catch(() => {});
      return false;
    }
    if (ev.code === "KeyV") {
      if (navigator.clipboard) navigator.clipboard.readText().then((text) => send(tab, { type: "input", data: text })).catch(() => {});
      return false;
    }
    return true;
  });
  tabs.set(id, tab);
  if (alive) connect(tab);
  return tab;
}

function fail(code) {
  const text =
    code === "too_many"
      ? ctx.t("Trop de consoles ouvertes.", "Too many consoles open.")
      : code === "command"
        ? ctx.t("Commande inconnue.", "Unknown command.")
        : ctx.t("Console indisponible.", "Console unavailable.");
  ctx.toast(text, true);
}

async function newTab(command) {
  let res = null;
  try {
    res = await ctx.api("/api/console/new", command ? { command } : {});
  } catch (e) {
    fail("network");
    return null;
  }
  if (!res || !res.ok) {
    fail(res && res.error);
    return null;
  }
  addTab(res.id, res.title, true);
  activate(res.id);
  return res.id;
}

async function closeTab(id) {
  const tab = tabs.get(id);
  if (!tab) return;
  if (tab.alive && !(await ctx.confirmBox(ctx.t("Fermer cette console ? Son processus sera arrêté.", "Close this console? Its process will be stopped.")))) return;
  tab.closing = true;
  try {
    await ctx.api("/api/console/close", { id });
  } catch (e) {
    fail("network");
  }
  try {
    if (tab.ws) tab.ws.close();
  } catch (e) {
    tab.ws = null;
  }
  tab.term.dispose();
  tab.box.remove();
  const ids = [...tabs.keys()];
  const idx = ids.indexOf(id);
  tabs.delete(id);
  if (!tabs.size) {
    activeId = null;
    await newTab();
    return;
  }
  if (activeId === id) {
    const rest = [...tabs.keys()];
    activate(rest[Math.min(idx, rest.length - 1)]);
  } else {
    renderStrip();
  }
}

async function openRequested() {
  let value = null;
  try {
    value = sessionStorage.getItem("console.open");
    if (value) sessionStorage.removeItem("console.open");
  } catch (e) {
    value = null;
  }
  if (value === "codex" || value === "claude" || value === "gemini") await newTab(value);
}

export async function mount(el, c) {
  root = el;
  ctx = c;
  addAsset("link", { rel: "stylesheet", href: "/vendor/xterm/xterm.css", "data-console": "xterm" });
  addAsset("link", { rel: "stylesheet", href: "/screens/console.css", "data-console": "own" });
  plus = ctx.el("button", { class: "console-plus", text: "+", title: ctx.t("Nouvelle console", "New console"), onclick: () => newTab() });
  strip = ctx.el("div", { class: "console-strip" });
  area = ctx.el("div", { class: "console-area" });
  root.replaceChildren(strip, area);
  sizeArea();
  observer = new ResizeObserver(() => fitTab(tabs.get(activeId)));
  observer.observe(area);
  window.addEventListener("resize", () => {
    sizeArea();
    fitTab(tabs.get(activeId));
  });
  let data = null;
  try {
    data = await ctx.api("/api/console");
  } catch (e) {
    fail("network");
    return;
  }
  token = data.token;
  for (const s of data.sessions) if (s.alive) addTab(s.id, s.title, true);
  if (tabs.size) activate([...tabs.keys()][0]);
  renderStrip();
  await openRequested();
  if (!tabs.size) await newTab();
}

export async function refresh() {
  if (!area) return;
  sizeArea();
  await openRequested();
  const tab = tabs.get(activeId);
  if (tab) {
    renderStrip();
    requestAnimationFrame(() => {
      fitTab(tab);
      tab.term.focus();
    });
  }
}
