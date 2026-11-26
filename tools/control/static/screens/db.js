let root = null;
let ctx = null;
let current = { name: null, page: 0, q: "" };

const fmtSize = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

function section(title, ...kids) {
  return ctx.el("section", { class: "db-block" }, ctx.el("h3", { class: "sub-title", text: title }), ...kids);
}

async function render() {
  const t = ctx.t;
  const el = ctx.el;
  const data = await ctx.api("/api/db");
  if (!data.reachable) {
    root.replaceChildren(el("p", { class: "verdict bad", text: t("La base ne répond pas : démarrez les services.", "The database does not answer: start the services.") }));
    return;
  }
  const mig = el(
    "div",
    { class: "checks" },
    el(
      "div",
      { class: `check ${data.behind ? "fail" : "ok"}` },
      el("span", { class: "st", text: data.behind ? t("En retard", "Behind") : "OK" }),
      el(
        "div",
        { class: "body" },
        el("strong", { text: `${t("Migration actuelle", "Current migration")} : ${data.current || "—"} ${data.current_title ? `(${data.current_title})` : ""}` }),
        el("p", { text: `${t("Dernière du code", "Latest in the code")} : ${data.heads.join(", ")}${data.behind ? ` — ${t(`${data.behind} à appliquer`, `${data.behind} to apply`)}` : ""}` }),
        el("p", { class: "hint", text: `${data.name} · ${data.size || "?"}` }),
      ),
      el(
        "div",
        { class: "acts" },
        el("button", { class: data.behind ? "primary small" : "small", type: "button", text: t("Mettre à jour (upgrade head)", "Upgrade (head)"), onclick: () => ctx.act(ctx.api("/api/db/upgrade", {}), t("Fait.", "Done.")).then(render) }),
        el("button", {
          class: "small ghost",
          type: "button",
          text: t("Revenir d'une migration…", "Go back one migration…"),
          onclick: async () => {
            const text = t(
              `Annuler la migration ${data.current} (${data.current_title || ""}). Ses tables, colonnes ou lignes ajoutées seront supprimées. Le panneau fait d'abord une sauvegarde de la base.`,
              `Undo migration ${data.current} (${data.current_title || ""}). The tables, columns or rows it added will be deleted. The panel first saves the database.`,
            );
            if (await ctx.typedConfirm(text, "DESCENDRE")) await ctx.act(ctx.api("/api/db/downgrade", { confirm: "DESCENDRE" }), t("Fait.", "Done."));
            render();
          },
        }),
      ),
    ),
  );
  const recent = el("table", { class: "journal" }, el("tbody", {}, data.recent.map((m) => el("tr", {}, el("td", { class: "mono", text: m.revision }), el("td", { text: m.title }), el("td", { text: m.revision === data.current ? t("← actuelle", "← current") : "" })))));

  const snapAge = data.demo_snapshot.exists ? new Date(data.demo_snapshot.at * 1000).toLocaleString(ctx.lang() === "fr" ? "fr-FR" : "en-GB") : t("aucune", "none");
  const demo = el(
    "div",
    {},
    el("p", {}, `${t("Sauvegarde de la démo (data/demo-snapshot.dump)", "Demo snapshot (data/demo-snapshot.dump)")} : `, el("strong", { text: snapAge })),
    el(
      "div",
      { class: "bar" },
      el("button", { type: "button", text: t("Faire la sauvegarde de la démo", "Take the demo snapshot"), onclick: () => ctx.runAction({ type: "snapshot" }).then(render) }),
      el("button", { type: "button", text: t("Restaurer la démo…", "Restore the demo…"), onclick: () => ctx.runAction({ type: "restore" }).then(render) }),
      el("button", { type: "button", text: t("Refaire le monde de démo (seed)…", "Build the demo world again (seed)…"), onclick: () => ctx.runAction({ type: "seed" }).then(render) }),
      el("button", { type: "button", text: t("Copie de sécurité maintenant", "Safety copy now"), onclick: () => ctx.act(ctx.api("/api/db/snapshot", { label: "manuel" }), t("Copie faite.", "Copy saved.")).then(render) }),
    ),
    data.snapshots.length
      ? el(
          "table",
          { class: "journal" },
          el("thead", {}, el("tr", {}, el("th", { text: t("Copie de sécurité", "Safety copy") }), el("th", { text: t("Taille", "Size") }))),
          el("tbody", {}, data.snapshots.map((s) => el("tr", {}, el("td", { class: "mono", text: s.name }), el("td", { text: fmtSize(s.size) })))),
        )
      : null,
    el("p", { class: "hint", text: t("Les copies de sécurité sont dans tools/control/var/snapshots (les 10 dernières). Restaurer l'une d'elles : `pg_restore` à la main, ou passez par les Scènes.", "Safety copies are in tools/control/var/snapshots (the last 10). Restoring one: `pg_restore` by hand, or use the Scenes.") }),
  );

  const tableList = el(
    "div",
    { class: "table-list" },
    data.tables.map((tb) => el("button", { class: "small", type: "button", onclick: () => openTable(tb.name, 0, "") }, el("span", { class: "mono", text: tb.name }), el("span", { class: "hint", text: ` ~${tb.rows} · ${fmtSize(tb.bytes)}` }))),
  );

  const actions = el("div", { id: "db-actions" });
  root.replaceChildren(
    section(t("Migrations", "Migrations"), mig, recent),
    section(t("Données de démo", "Demo data"), demo),
    section(t("Actions du personnel (par l'API de l'app, journalisées)", "Staff actions (through the app's API, audited)"), actions),
    section(t("Parcourir les tables (lecture seule)", "Browse the tables (read only)"), el("p", { class: "hint", text: t("Les colonnes sensibles (HMAC, chiffrées, mots de passe) sont masquées.", "Sensitive columns (HMAC, encrypted, passwords) are hidden.") }), tableList, el("div", { id: "db-table" })),
    section(
      t("Ce que le panneau ne fait pas", "What the panel does not do"),
      el(
        "ul",
        { class: "hint" },
        el("li", { text: t("Rendre un utilisateur modérateur : un compte utilisateur ne devient jamais personnel (règle de l'app). Créez un compte du personnel : `uv run python -m app.cli create-staff --email … --nickname … --name \"…\" --role moderator` dans backend (le mot de passe est demandé, caché).", "Make a user a moderator: a user account never becomes staff (app rule). Create a staff account: `uv run python -m app.cli create-staff --email … --nickname … --name \"…\" --role moderator` in backend (the password is asked, hidden).") }),
        el("li", { text: t("Ouvrir une boutique « vérifiée » d'un clic : pas de route pour ça dans le backend ; le seed a déjà des boutiques vérifiées.", "Open a store as verified in one click: the backend has no route for it; the seed already has verified stores.") }),
        el("li", { text: t("Écrire dans la base en SQL : jamais. Les changements passent par l'app.", "Write to the database with SQL: never. Changes go through the app.") }),
      ),
    ),
  );
  renderActions();
  if (current.name) openTable(current.name, current.page, current.q);
}

async function renderActions() {
  const t = ctx.t;
  const el = ctx.el;
  const box = root.querySelector("#db-actions");
  const [claims, jobs] = await Promise.all([ctx.api("/api/db/claims"), ctx.api("/api/db/jobs?state=failing")]);
  const claimRows = claims.length
    ? claims.map((c) =>
        el(
          "div",
          { class: "check info" },
          el("span", { class: "st mono", text: c.created }),
          el("div", { class: "body" }, el("strong", { text: c.title }), el("p", { class: "hint mono", text: c.id })),
          el(
            "div",
            { class: "acts" },
            el("button", {
              class: "small",
              type: "button",
              text: t("Approuver (modérateur)", "Approve (moderator)"),
              onclick: async () => {
                const ok = await ctx.confirmBox(
                  t(
                    "Approuver ce litige en tant que « moderator » ? Vous confirmez que le numéro ou la boutique signalé apparaît dans les preuves (règle d'approbation). L'action est journalisée par l'app.",
                    "Approve this dispute as 'moderator'? You confirm the reported number or store appears in the evidence (approval rule). The app logs the action.",
                  ),
                );
                if (ok) await ctx.act(ctx.api("/api/db/approve", { id: c.id, target_confirmed: true }), t("Approuvé.", "Approved."));
                renderActions();
              },
            }),
          ),
        ),
      )
    : [el("p", { class: "hint", text: t("Aucun litige en attente de modération.", "No dispute waiting for moderation.") })];
  const jobRows = jobs.jobs && jobs.jobs.length
    ? jobs.jobs.map((j) =>
        el(
          "div",
          { class: "check warn" },
          el("span", { class: "st mono", text: `×${j.attempts}` }),
          el("div", { class: "body" }, el("strong", { class: "mono", text: j.job_type }), el("p", { class: "hint", text: (j.last_error || "").slice(0, 200) })),
          el("div", { class: "acts" }, el("button", { class: "small", type: "button", text: t("Réessayer", "Retry"), onclick: () => ctx.act(ctx.api("/api/db/retry", { id: j.id }), t("Renvoyé au worker.", "Sent to the worker again.")).then(renderActions) })),
        ),
      )
    : [el("p", { class: "hint", text: jobs.error ? `${t("Liste indisponible", "List unavailable")} (${jobs.error})` : t("Aucune tâche en échec.", "No failing job.") })];
  const evidenceInput = el("input", { class: "mono", placeholder: t("id de la preuve", "evidence id"), size: 38 });
  box.replaceChildren(
    el("h4", { text: t("Litiges en attente de modération", "Disputes waiting for moderation") }),
    el("div", { class: "checks" }, claimRows),
    el("h4", { text: t("Tâches en échec (outbox)", "Failing jobs (outbox)") }),
    el("div", { class: "checks" }, jobRows),
    el("h4", { text: t("Relancer le traitement d'une preuve", "Process an evidence file again") }),
    el(
      "div",
      { class: "bar" },
      evidenceInput,
      el("button", { class: "small", type: "button", text: t("Relancer (admin)", "Run again (admin)"), onclick: () => ctx.act(ctx.api("/api/db/reprocess", { id: evidenceInput.value.trim() }), t("Relancé.", "Started again.")) }),
    ),
  );
}

async function openTable(name, page, q) {
  const t = ctx.t;
  const el = ctx.el;
  current = { name, page, q };
  const box = root.querySelector("#db-table");
  const data = await ctx.api(`/api/db/table?name=${encodeURIComponent(name)}&page=${page}&q=${encodeURIComponent(q)}`);
  if (data.error) {
    box.replaceChildren(el("p", { class: "verdict bad", text: data.error }));
    return;
  }
  const search = el("input", { type: "search", value: q, placeholder: t("Chercher dans cette table…", "Search this table…") });
  search.addEventListener("keydown", (e) => e.key === "Enter" && openTable(name, 0, search.value));
  const pages = data.total === null ? 1 : Math.max(1, Math.ceil(data.total / data.per_page));
  box.replaceChildren(
    el(
      "div",
      { class: "bar" },
      el("strong", { class: "mono", text: name }),
      el("span", { class: "hint", text: `${data.total ?? "?"} ${t("lignes", "rows")} · ${t("page", "page")} ${page + 1}/${pages}` }),
      search,
      el("button", { class: "small", type: "button", text: "◀", disabled: page === 0 ? true : undefined, onclick: () => openTable(name, page - 1, q) }),
      el("button", { class: "small", type: "button", text: "▶", disabled: page + 1 >= pages ? true : undefined, onclick: () => openTable(name, page + 1, q) }),
    ),
    el(
      "div",
      { class: "table-scroll" },
      el(
        "table",
        { class: "journal" },
        el("thead", {}, el("tr", {}, data.columns.map((c) => el("th", { class: "mono", title: c.type, text: c.name })))),
        el("tbody", {}, data.rows.map((r) => el("tr", {}, data.columns.map((c) => el("td", { class: "mono", text: r[c.name] === null || r[c.name] === undefined ? "" : String(r[c.name]) }))))),
      ),
    ),
  );
}

export async function mount(el, c) {
  root = el;
  ctx = c;
  if (!document.getElementById("db-css")) document.head.append(ctx.el("link", { id: "db-css", rel: "stylesheet", href: "/screens/db.css" }));
  await render();
}

export async function refresh() {
  await render();
}
