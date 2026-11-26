let root = null;
let ctx = null;
let poll = null;

function stateLine(job) {
  const t = ctx.t;
  if (!job.started) return "";
  if (job.running) return t("Vérifications en cours…", "Checks running…");
  if (job.ok) return t(`Validé : ${job.commit}`, `Committed: ${job.commit}`);
  return t("Refusé : une vérification a échoué (rien n'a été validé).", "Refused: a check failed (nothing was committed).");
}

async function render() {
  const t = ctx.t;
  const el = ctx.el;
  const data = await ctx.api("/api/commit");
  const selected = new Set(data.files.filter((f) => !f.blocked).map((f) => f.path));
  const message = el("textarea", { rows: 3, class: "mono commit-msg", placeholder: t("Message du commit (ce qui change et pourquoi)", "Commit message (what changes and why)") });
  const level = el("select", {}, el("option", { value: "quick", text: t("Rapide : ruff, tests unitaires, pnpm check des parties touchées", "Quick: ruff, unit tests, pnpm check of the parts touched") }), el("option", { value: "full", text: t("Complet : + tests d'intégration (plusieurs minutes)", "Full: + integration tests (several minutes)") }));
  const diffBox = el("pre", { class: "mono commit-diff", hidden: true });
  const rows = data.files.map((f) => {
    const box = el("input", { type: "checkbox", checked: f.blocked ? undefined : true, disabled: f.blocked ? true : undefined });
    box.addEventListener("change", () => (box.checked ? selected.add(f.path) : selected.delete(f.path)));
    return el(
      "tr",
      {},
      el("td", {}, box),
      el("td", { class: "mono", text: f.code }),
      el("td", { class: "mono" }, el("button", { class: "ghost small", type: "button", text: f.path, onclick: () => showDiff(f.path, diffBox) })),
      el("td", { text: f.blocked ? t("jamais validé (secret)", "never committed (secret)") : "" }),
      el("td", {}, f.blocked ? null : el("button", {
        class: "small",
        type: "button",
        text: t("Annuler ce fichier", "Undo this file"),
        onclick: async () => {
          if (await ctx.confirmBox(t(`Mettre « ${f.path} » de côté (git stash) ? Il revient avec « git stash pop ».`, `Set '${f.path}' aside (git stash)? It comes back with 'git stash pop'.`))) {
            await ctx.act(ctx.api("/api/commit/undo", { path: f.path }), t("Mis de côté.", "Set aside."));
            render();
          }
        },
      })),
    );
  });
  const go = el("button", {
    class: "primary",
    type: "button",
    disabled: data.frozen || data.job.running ? true : undefined,
    text: t("Vérifier puis valider", "Check then commit"),
    onclick: async () => {
      const res = await ctx.act(ctx.api("/api/commit/run", { message: message.value, level: level.value, files: [...selected] }));
      if (res && res.ok) watch();
    },
  });
  root.replaceChildren(
    el("p", { class: "hint", text: t("Le panneau lance les vérifications, lit le vrai code de sortie de chacune, et ne valide que si tout passe. Il ne pousse jamais (git push reste à faire vous-même). Les fichiers de secrets (.env…) ne sont jamais validés.", "The panel runs the checks, reads each real exit code, and commits only if everything passes. It never pushes (git push stays yours). Secret files (.env…) are never committed.") }),
    data.frozen ? el("p", { class: "verdict bad", text: t("Gel du jour de démo actif : pas de commit.", "Demo-day freeze on: no commit.") }) : null,
    el("p", {}, `${t("Branche", "Branch")} : `, el("strong", { class: "mono", text: data.branch }), ` · ${data.files.length} ${t("fichier(s) changé(s)", "changed file(s)")}`),
    el("div", { class: "table-scroll" }, el("table", { class: "journal" }, el("tbody", {}, rows))),
    diffBox,
    el("div", { class: "commit-form" }, message, el("div", { class: "bar" }, level, go)),
    el("p", { class: "verdict", id: "commit-state", text: stateLine(data.job) }),
    el("ol", { class: "commit-steps", id: "commit-steps" }),
    el("pre", { class: "mono commit-log", id: "commit-log" }),
  );
  if (data.job.running) watch();
  else showSteps(data.job);
}

function showSteps(job) {
  const el = ctx.el;
  const list = root.querySelector("#commit-steps");
  if (!list) return;
  list.replaceChildren(...(job.steps || []).map((s) => el("li", { class: s.state, text: `${s.name} — ${s.state}${s.code !== null && s.code !== undefined ? ` (exit ${s.code})` : ""}${s.detail ? ` · ${s.detail}` : ""}` })));
  const state = root.querySelector("#commit-state");
  state.textContent = stateLine(job);
  state.className = `verdict ${job.running ? "" : job.ok ? "good" : job.started ? "bad" : ""}`;
}

async function showDiff(path, box) {
  const d = await ctx.api(`/api/commit/diff?path=${encodeURIComponent(path)}`);
  box.hidden = false;
  box.replaceChildren(...(d.text || "").split("\n").slice(0, 3000).map((ln) => ctx.el("span", { class: ln.startsWith("+") ? "add" : ln.startsWith("-") ? "del" : undefined, text: `${ln}\n` })));
}

function watch() {
  clearInterval(poll);
  poll = setInterval(async () => {
    const d = await ctx.api("/api/commit/log");
    showSteps(d.job);
    const log = root.querySelector("#commit-log");
    if (log) {
      log.textContent = d.text.slice(-6000);
      log.scrollTop = log.scrollHeight;
    }
    if (!d.job.running) {
      clearInterval(poll);
      render();
    }
  }, 2000);
}

export async function mount(el, c) {
  root = el;
  ctx = c;
  if (!document.getElementById("commit-css")) document.head.append(ctx.el("link", { id: "commit-css", rel: "stylesheet", href: "/screens/commit.css" }));
  await render();
}

export async function refresh() {
  await render();
}
