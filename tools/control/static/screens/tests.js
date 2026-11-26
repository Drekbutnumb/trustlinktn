let ctx;
let box;
let state = { running: null, history: [], targets: [] };
let timer = null;
let view = { id: null, offset: 0, text: "", follow: true };
let pathInput;
let logBox;
let logTitle;
let listBox;
let runBox;
let histBox;

const ERR = /(\bFAILED\b|\bERROR\b|Traceback|\bError\b|\bfailed\b)/;
const ERRORS = { busy: ["Un test tourne déjà.", "A test is already running."], bad_target: ["Cible inconnue.", "Unknown target."], bad_path: ["Chemin refusé : il doit ressembler à tests/…/test_x.py et exister dans backend.", "Path refused: it must look like tests/…/test_x.py and exist in backend."], services_down: ["La base de données ne tourne pas. Démarrez les services d'abord.", "The database is not running. Start the services first."], start_failed: ["Le test n'a pas pu démarrer.", "The test could not start."] };

function when(ts) {
  const d = new Date(ts * 1000);
  return d.toLocaleString(ctx.lang() === "fr" ? "fr-FR" : "en-GB", { dateStyle: "short", timeStyle: "medium" });
}

function dur(s) {
  s = Math.round(s || 0);
  return s >= 60 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${s} s`;
}

function label(key) {
  const t = state.targets.find((x) => x.key === key);
  return t ? ctx.pick(t.label) : key;
}

function fail(code) {
  const e = ERRORS[code];
  ctx.toast(e ? ctx.t(e[0], e[1]) : String(code), true);
}

async function start(target, path) {
  const res = await ctx.api("/api/tests/run", { target, path });
  if (!res.ok) return fail(res.error);
  view = { id: res.id, offset: 0, text: "", follow: true };
  await load();
  await tail();
}

function paintLog() {
  logBox.replaceChildren();
  for (const line of view.text.split("\n")) {
    logBox.append(ctx.el("div", { class: ERR.test(line) ? "err" : "", text: line }));
  }
  if (view.follow) logBox.scrollTop = logBox.scrollHeight;
}

async function tail() {
  if (!view.id) return;
  const res = await ctx.api(`/api/tests/log?id=${encodeURIComponent(view.id)}&offset=${view.offset}`);
  if (res.error) return;
  if (res.text) {
    view.text += res.text;
    view.offset = res.offset;
    paintLog();
  }
}

async function load() {
  state = await ctx.api("/api/tests");
  paint();
  schedule();
}

function schedule() {
  clearTimeout(timer);
  if (state.running) {
    timer = setTimeout(async () => {
      try {
        await tail();
        await load();
        if (!state.running) await tail();
      } catch (e) {
        schedule();
      }
    }, 1500);
  }
}

function targetButton(t) {
  const busy = !!state.running;
  return ctx.el(
    "div",
    { class: "test-card" },
    ctx.el("button", { class: "secondary", disabled: busy ? "disabled" : null, onclick: () => start(t.key), text: ctx.pick(t.label) }),
    ctx.el("code", { class: "copy small", title: ctx.t("Cliquer pour copier", "Click to copy"), onclick: () => ctx.copyText(t.command), text: t.command }),
  );
}

function paint() {
  listBox.replaceChildren();
  for (const t of state.targets) if (t.key !== "file") listBox.append(targetButton(t));

  runBox.replaceChildren();
  const r = state.running;
  if (r) {
    runBox.append(
      ctx.el(
        "div",
        { class: "bar" },
        ctx.el("span", { class: "chip", text: ctx.t("En cours", "Running") }),
        ctx.el("strong", { text: label(r.target) + (r.path ? ` : ${r.path}` : "") }),
        ctx.el("span", { class: "hint", text: ctx.t("depuis ", "since ") + when(r.started) }),
        ctx.el("button", {
          class: "ghost",
          text: ctx.t("Arrêter", "Stop"),
          onclick: async () => {
            if (!(await ctx.confirmBox(ctx.t("Arrêter ce test ?", "Stop this test?")))) return;
            await ctx.act(ctx.api("/api/tests/stop", {}), ctx.t("Arrêt demandé", "Stop asked"));
            await load();
          },
        }),
      ),
    );
  }

  histBox.replaceChildren();
  const head = ctx.el(
    "tr",
    {},
    ...[
      ["Cible", "Target"],
      ["Début", "Started"],
      ["Durée", "Duration"],
      ["Code de sortie", "Exit code"],
      ["Résumé", "Summary"],
      ["", ""],
    ].map(([fr, en]) => ctx.el("th", { text: fr ? ctx.t(fr, en) : "" })),
  );
  const rows = state.history.map((h) =>
    ctx.el(
      "tr",
      {},
      ctx.el("td", { text: label(h.target) + (h.path ? ` : ${h.path}` : "") }),
      ctx.el("td", { class: "mono", text: when(h.started) }),
      ctx.el("td", { class: "mono", text: dur(h.seconds) }),
      ctx.el("td", { class: "mono " + (h.ok ? "" : "bad"), text: `${h.code}` + (h.ok ? "" : h.stopped ? ctx.t(" (arrêté)", " (stopped)") : "") }),
      ctx.el("td", { class: h.ok ? "" : "bad", text: h.summary || "" }),
      ctx.el("td", {}, ctx.el("a", {
        href: "#",
        text: ctx.t("Voir le journal", "View log"),
        onclick: async (ev) => {
          ev.preventDefault();
          view = { id: h.id, offset: 0, text: "", follow: false };
          logTitle.textContent = `${label(h.target)} · ${when(h.started)}`;
          await tail();
          paintLog();
        },
      })),
    ),
  );
  histBox.append(
    ctx.el("table", { class: "journal" }, ctx.el("thead", {}, head), ctx.el("tbody", {}, ...(rows.length ? rows : [ctx.el("tr", {}, ctx.el("td", { colspan: "6", class: "hint", text: ctx.t("Aucun test lancé pour l'instant.", "No test run yet.") }))]))),
  );
  if (r && view.id === r.id) logTitle.textContent = `${label(r.target)} · ${when(r.started)}`;
}

export async function mount(root, c) {
  ctx = c;
  box = root;
  pathInput = ctx.el("input", { type: "text", placeholder: "tests/api/test_x.py", size: "40" });
  listBox = ctx.el("div", { class: "test-grid" });
  runBox = ctx.el("div");
  histBox = ctx.el("div");
  logTitle = ctx.el("div", { class: "sub-title", text: "" });
  logBox = ctx.el("pre", { class: "log" });
  logBox.addEventListener("scroll", () => {
    view.follow = logBox.scrollTop + logBox.clientHeight >= logBox.scrollHeight - 20;
  });
  if (!document.getElementById("tests-css")) document.head.append(ctx.el("link", { id: "tests-css", rel: "stylesheet", href: "/screens/tests.css" }));
  box.append(
    ctx.el("p", { class: "hint", text: ctx.t("Un test a réussi seulement si le code de sortie est 0, quelle que soit la dernière ligne affichée.", "A test passed only if the exit code is 0, whatever the last line says.") }),
    listBox,
    ctx.el(
      "div",
      { class: "bar" },
      ctx.el("span", { class: "label", text: ctx.t("Un fichier du backend", "One backend file") }),
      pathInput,
      ctx.el("button", {
        class: "secondary",
        text: ctx.t("Lancer ce fichier", "Run this file"),
        onclick: () => start("file", pathInput.value.trim()),
      }),
    ),
    runBox,
    ctx.el("div", { class: "test-log" }, logTitle, logBox),
    ctx.el("div", { class: "sub-title", text: ctx.t("Historique (20 derniers)", "History (last 20)") }),
    histBox,
  );
  await load();
}

export async function refresh() {
  await load();
}
