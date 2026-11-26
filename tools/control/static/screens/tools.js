let ctx;
let state = { jobs: [], running: null };
let timer = null;
let qInput;
let pathInput;
let resultBox;
let jobsBox;
let statusBox;
let logBox;

const ERRORS = {
  bad_query: ["Le texte cherché doit faire entre 2 et 200 caractères.", "The search text must be 2 to 200 characters."],
  bad_path: ["Dossier refusé : il doit exister dans le projet, sans « .. ».", "Folder refused: it must exist in the project, without “..”."],
  search_failed: ["La recherche a échoué.", "The search failed."],
  bad_job: ["Tâche inconnue.", "Unknown job."],
  busy: ["Une tâche tourne déjà.", "A job is already running."],
  start_failed: ["La tâche n'a pas pu démarrer.", "The job could not start."],
  frozen: ["Gel du jour de démo actif : cette action est bloquée.", "Demo-day freeze is on: this action is blocked."],
};

function fail(code) {
  const e = ERRORS[code];
  ctx.toast(e ? ctx.t(e[0], e[1]) : String(code), true);
}

async function doSearch() {
  const q = qInput.value.trim();
  const path = pathInput.value.trim();
  const res = await ctx.api(`/api/tools/search?q=${encodeURIComponent(q)}&path=${encodeURIComponent(path)}`);
  resultBox.replaceChildren();
  if (!res.ok) return fail(res.error);
  if (!res.hits.length) {
    resultBox.append(ctx.el("p", { class: "hint", text: ctx.t("Aucun résultat.", "No result.") }));
    return;
  }
  const rows = res.hits.map((h) =>
    ctx.el(
      "tr",
      {},
      ctx.el("td", {}, ctx.el("code", { class: "copy", title: ctx.t("Cliquer pour copier", "Click to copy"), onclick: () => ctx.copyText(`${h.file}:${h.line}`), text: `${h.file}:${h.line}` })),
      ctx.el("td", { class: "mono", text: h.text }),
    ),
  );
  resultBox.append(
    ctx.el("p", { class: "hint", text: ctx.t(`${res.hits.length} résultat(s)`, `${res.hits.length} result(s)`) + (res.truncated ? ctx.t(" (liste coupée)", " (list cut)") : "") }),
    ctx.el("table", { class: "journal" }, ctx.el("tbody", {}, ...rows)),
  );
}

async function run(job) {
  const res = await ctx.api("/api/tools/run", { job: job.key });
  if (res.ok === false) return fail(res.error);
  await load();
}

function paintJobs() {
  jobsBox.replaceChildren();
  const busy = !!state.running;
  for (const j of state.jobs) {
    jobsBox.append(
      ctx.el(
        "div",
        { class: "tools-card" },
        ctx.el("button", { class: "secondary", disabled: busy ? "disabled" : null, text: ctx.pick(j.label), onclick: () => run(j) }),
        ctx.el("div", { class: "hint", text: ctx.pick(j.about) }),
        ctx.el("code", { class: "copy small", onclick: () => ctx.copyText(j.command), text: `${j.dir === "." ? "" : j.dir + " : "}${j.command}` }),
      ),
    );
  }
}

async function paintJob() {
  const res = await ctx.api("/api/tools/job");
  statusBox.replaceChildren();
  if (!res.run) {
    logBox.textContent = "";
    return res;
  }
  const r = res.run;
  const label = state.jobs.find((j) => j.key === r.job);
  const name = label ? ctx.pick(label.label) : r.job;
  if (res.running) {
    statusBox.append(
      ctx.el(
        "div",
        { class: "bar" },
        ctx.el("span", { class: "chip", text: ctx.t("En cours", "Running") }),
        ctx.el("strong", { text: name }),
        ctx.el("button", {
          class: "ghost",
          text: ctx.t("Arrêter", "Stop"),
          onclick: async () => {
            if (!(await ctx.confirmBox(ctx.t("Arrêter cette tâche ?", "Stop this job?")))) return;
            await ctx.act(ctx.api("/api/tools/stop", {}), ctx.t("Arrêt demandé", "Stop asked"));
          },
        }),
      ),
    );
  } else {
    statusBox.append(
      ctx.el(
        "div",
        { class: "bar" },
        ctx.el("strong", { text: name }),
        ctx.el("span", { class: "verdict " + (r.code === 0 ? "good" : "bad"), text: ctx.t("Code de sortie : ", "Exit code: ") + r.code }),
      ),
    );
  }
  logBox.textContent = res.log;
  logBox.scrollTop = logBox.scrollHeight;
  return res;
}

function schedule(running) {
  clearTimeout(timer);
  if (running) timer = setTimeout(load, 1500);
}

async function load() {
  state = await ctx.api("/api/tools");
  paintJobs();
  const res = await paintJob();
  schedule(res.running);
}

export async function mount(root, c) {
  ctx = c;
  qInput = ctx.el("input", { type: "text", placeholder: ctx.t("Texte à chercher", "Text to find"), size: "36", onkeydown: (e) => e.key === "Enter" && doSearch() });
  pathInput = ctx.el("input", { type: "text", placeholder: ctx.t("Dossier (facultatif) : backend/app", "Folder (optional): backend/app"), size: "30", onkeydown: (e) => e.key === "Enter" && doSearch() });
  resultBox = ctx.el("div");
  jobsBox = ctx.el("div", { class: "tools-grid" });
  statusBox = ctx.el("div");
  logBox = ctx.el("pre", { class: "log" });
  if (!document.getElementById("tools-css")) {
    const style = ctx.el("style", { id: "tools-css" });
    style.textContent = ".tools-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px}.tools-card{display:flex;flex-direction:column;gap:6px;padding:10px;border:1px solid var(--line);border-radius:var(--radius);background:var(--panel)}.tools-card code{word-break:break-all}";
    document.head.append(style);
  }
  root.append(
    ctx.el("div", { class: "sub-title", text: ctx.t("Chercher dans le code", "Search the code") }),
    ctx.el("div", { class: "bar" }, qInput, pathInput, ctx.el("button", { class: "secondary", text: ctx.t("Chercher", "Search"), onclick: doSearch })),
    resultBox,
    ctx.el("div", { class: "sub-title", text: ctx.t("Tâches", "Jobs") }),
    ctx.el("p", { class: "hint", text: ctx.t("Une tâche a réussi seulement si le code de sortie est 0.", "A job succeeded only if the exit code is 0.") }),
    jobsBox,
    statusBox,
    logBox,
  );
  await load();
}

export async function refresh() {
  await load();
}
