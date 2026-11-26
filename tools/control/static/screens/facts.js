let root = null;
let ctx = null;
let sub = "numbers";
let body = null;
let tabs = null;
const state = { claim: "", store: "", evidence: "", q: "" };

const KINDS = {
  claim: ["Litige", "Dispute"],
  entry: ["Message du fil", "Thread entry"],
  evidence: ["Preuve", "Evidence"],
  ai: ["Contrôle IA", "AI check"],
  job: ["Tâche de fond", "Background job"],
  notification: ["Notification", "Notification"],
  audit: ["Journal d'audit", "Audit log"],
};

const PUBLIC = {
  unverified: ["Non vérifié", "Not verified"],
  final_review: ["Revue finale", "Final review"],
  verified: ["Vérifié par un modérateur", "Verified by a moderator"],
};

const ERRORS = {
  bad_id: ["Identifiant invalide.", "Invalid id."],
  bad_search: ["Recherche invalide.", "Invalid search."],
  bad_store: ["Boutique inconnue : donnez un lien ou un nom court.", "Unknown store: give a link or a short name."],
  store_not_found: ["Boutique introuvable.", "Store not found."],
  not_found: ["Introuvable.", "Not found."],
  no_claim: ["Aucun litige sur cette boutique : la route du personnel a besoin d'un litige.", "No dispute about this store: the staff route needs one."],
  database_unreachable: ["La base ne répond pas.", "The database does not answer."],
  app_unreachable: ["L'application ne répond pas.", "The app does not answer."],
  api: ["Refusé par l'application", "Refused by the app"],
};

function problem(data) {
  const t = ctx.t;
  const e = ERRORS[data.error] || [data.error, data.error];
  const extra = data.status ? ` (${data.status}${data.code ? ` ${data.code}` : ""})` : "";
  return ctx.el("p", { class: "verdict bad", text: t(e[0], e[1]) + extra });
}

function fmtTime(sec) {
  if (!sec) return "—";
  const d = new Date(sec * 1000);
  return d.toLocaleString(ctx.lang() === "fr" ? "fr-FR" : "en-GB");
}

function table(headers, rows) {
  const el = ctx.el;
  return el(
    "table",
    { class: "journal" },
    el("thead", {}, el("tr", {}, ...headers.map((h) => el("th", { text: h })))),
    el("tbody", {}, ...rows.map((r) => el("tr", {}, ...r.map((c) => el("td", { class: "mono", text: c == null ? "—" : String(c) }))))),
  );
}

function tile(label, value, list) {
  const el = ctx.el;
  return el(
    "div",
    { class: "facts-tile" },
    el("div", { class: "num", text: value == null ? "—" : String(value) }),
    el("div", { class: "what", text: label }),
    list && Object.keys(list).length
      ? el("ul", {}, ...Object.entries(list).map(([k, v]) => el("li", { class: "mono", text: `${k} : ${v}` })))
      : null,
  );
}

async function showNumbers() {
  const t = ctx.t;
  const el = ctx.el;
  const d = await ctx.api("/api/facts/numbers");
  const pub = Object.fromEntries(Object.entries(d.public_by_state || {}).map(([k, v]) => [t(...(PUBLIC[k] || [k, k])), v]));
  const total = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);
  const tiles = [];
  if (d.error) tiles.push(problem(d));
  else {
    tiles.push(
      tile(t("Litiges", "Disputes"), total(d.claims_by_status), d.claims_by_status),
      tile(t("Litiges publics", "Public disputes"), total(d.public_by_state), pub),
      tile(t("Boutiques", "Stores"), d.stores_total, { [t("vérifiées", "verified")]: d.stores_verified, [t("non vérifiées", "not verified")]: Math.max(0, d.stores_total - d.stores_verified) }),
      tile(t("Commandes", "Orders"), total(d.orders_by_status), d.orders_by_status),
      tile(t("Comptes", "Accounts"), d.users),
      tile(t("Fichiers de preuve", "Evidence files"), d.evidence_total, d.evidence_by_processing),
      tile(t("Notifications aujourd'hui", "Notifications today"), d.notifications_today),
    );
  }
  const a = d.api || {};
  tiles.push(
    tile(t("Vitesse de l'API (médiane)", "API speed (median)"), a.p50 == null ? null : `${a.p50} ms`, { [t("échantillon", "sample")]: a.samples }),
    tile(t("Vitesse de l'API (95e centile)", "API speed (95th percentile)"), a.p95 == null ? null : `${a.p95} ms`),
  );
  const tr = d.tests;
  tiles.push(
    tr
      ? tile(t("Dernier test du panneau", "Last panel test run"), tr.ok ? "OK" : t("Échec", "Failed"), { [tr.target]: tr.summary, [t("durée", "time")]: `${tr.seconds} s` })
      : tile(t("Dernier test du panneau", "Last panel test run"), "—"),
  );
  body.replaceChildren(
    el("div", { class: "facts-row" }, el("button", { class: "secondary small", type: "button", text: t("Actualiser", "Refresh"), onclick: () => render() })),
    el("div", { class: "facts-tiles" }, ...tiles),
  );
}

async function showStory() {
  const t = ctx.t;
  const el = ctx.el;
  const list = await ctx.api(`/api/facts/claims?q=${encodeURIComponent(state.q)}`);
  const input = el("input", { type: "search", value: state.q, placeholder: t("Titre ou numéro de dossier", "Title or case number") });
  const go = () => {
    state.q = input.value;
    render();
  };
  input.addEventListener("keydown", (e) => e.key === "Enter" && go());
  const parts = [el("div", { class: "facts-row" }, input, el("button", { class: "secondary small", type: "button", text: t("Chercher", "Search"), onclick: go }))];
  if (list.error) parts.push(problem(list));
  else {
    parts.push(
      el(
        "table",
        { class: "journal" },
        el("thead", {}, el("tr", {}, ...[t("Dossier", "Case"), t("Titre", "Title"), t("Statut", "Status"), t("Créé", "Created"), ""].map((h) => el("th", { text: h })))),
        el(
          "tbody",
          {},
          ...list.claims.map((c) =>
            el(
              "tr",
              {},
              el("td", { class: "mono", text: c.case_number || "—" }),
              el("td", { text: c.title }),
              el("td", { class: "mono", text: c.status }),
              el("td", { class: "mono", text: c.created }),
              el("td", {}, el("button", { class: "small", type: "button", text: t("Voir l'histoire", "Show the story"), onclick: () => openStory(c.id) })),
            ),
          ),
        ),
      ),
    );
  }
  parts.push(el("div", { id: "facts-story" }));
  body.replaceChildren(...parts);
  if (state.claim) await openStory(state.claim);
}

async function openStory(id) {
  const t = ctx.t;
  const el = ctx.el;
  state.claim = id;
  const host = document.getElementById("facts-story");
  if (!host) return;
  const s = await ctx.api(`/api/facts/story?id=${encodeURIComponent(id)}`);
  if (s.error) {
    host.replaceChildren(problem(s));
    return;
  }
  host.replaceChildren(
    el("h3", { class: "sub-title", text: `${t("Histoire du dossier", "Story of case")} ${s.case_number || s.id}` }),
    el(
      "ol",
      { class: "facts-line" },
      ...s.events.map((e) =>
        el(
          "li",
          { class: e.kind },
          el("div", { class: "when mono", text: fmtTime(e.at) }),
          el("strong", { text: `${t(...(KINDS[e.kind] || [e.kind, e.kind]))} · ${e.label}` }),
          el("div", { class: "hint", text: [e.who, e.detail, e.source].filter(Boolean).join(" · ") }),
        ),
      ),
    ),
  );
}

async function showTier() {
  const t = ctx.t;
  const el = ctx.el;
  const input = el("input", { type: "search", value: state.store, placeholder: t("Lien ou nom court de la boutique", "Store link or short name") });
  const go = () => {
    state.store = input.value;
    render();
  };
  input.addEventListener("keydown", (e) => e.key === "Enter" && go());
  const parts = [
    el("div", { class: "facts-row" }, input, el("button", { class: "secondary small", type: "button", text: t("Expliquer le niveau", "Explain the tier"), onclick: go })),
    el("p", { class: "hint", text: t("Le niveau décrit l'état des preuves. Le chiffre du score reste interne et n'est pas affiché.", "The tier describes the state of the evidence. The score number stays internal and is not shown.") }),
  ];
  if (state.store) {
    const d = await ctx.api(`/api/facts/tier?store=${encodeURIComponent(state.store)}`);
    if (d.error) parts.push(problem(d));
    else {
      const f = d.facts || {};
      parts.push(
        el(
          "div",
          { class: "checks" },
          el("div", { class: "check info" }, el("span", { class: "st", text: d.tier }), el("div", { class: "body" }, el("strong", { text: d.name }), el("p", { class: "hint", text: `${t("Version du calcul", "Calculation version")} ${d.score_version} · ${d.computed_at || ""}` }))),
        ),
        table(
          [t("Fait", "Fact"), t("Valeur", "Value")],
          [
            [t("Niveau proposé", "Proposed tier"), d.proposed_tier || "—"],
            [t("Niveau candidat", "Candidate tier"), d.candidate_tier],
            [t("Litiges sur la boutique", "Disputes about the store"), d.claims_total],
            [t("Litiges comptés", "Disputes counted"), d.claims_counted],
            [t("Groupes de déclarants indépendants", "Independent groups of reporters"), f.independent_groups],
            [t("Examinés par un modérateur", "Reviewed by a moderator"), f.reviewed],
            [t("En cours d'examen", "Under review"), f.under_review],
            [t("En revue finale", "In final review"), f.under_final_review],
            [t("Retenu par une alerte", "Held by an alert"), (d.held_by || []).length],
            ...Object.entries(d.params || {}).map(([k, v]) => [k, v]),
          ],
        ),
      );
    }
  }
  body.replaceChildren(...parts);
}

async function showAi() {
  const t = ctx.t;
  const d = await ctx.api("/api/facts/ai");
  if (d.error) {
    body.replaceChildren(problem(d));
    return;
  }
  body.replaceChildren(
    ctx.el("p", { class: "hint", text: t("Les 50 derniers appels. La base ne garde ni succès/échec ni repli : ces colonnes n'existent pas. Aucun texte de demande ou de réponse.", "The last 50 calls. The database keeps no success/failure nor fallback: those columns do not exist. No request or answer text.") }),
    table(
      [t("Heure (UTC)", "Time (UTC)"), t("Tâche", "Task"), t("Source", "Source"), t("Modèle", "Model"), t("Durée (ms)", "Duration (ms)"), t("Confiance", "Confidence")],
      d.calls.map((c) => [c.at, c.task, c.source, c.model, c.latency_ms, c.confidence]),
    ),
  );
}

async function showEvidence() {
  const t = ctx.t;
  const el = ctx.el;
  const input = el("input", { type: "search", value: state.evidence, placeholder: t("Identifiant de la preuve", "Evidence id") });
  const go = () => {
    state.evidence = input.value;
    render();
  };
  input.addEventListener("keydown", (e) => e.key === "Enter" && go());
  const parts = [el("div", { class: "facts-row" }, input, el("button", { class: "secondary small", type: "button", text: t("Ouvrir la preuve", "Open the evidence"), onclick: go }))];
  if (state.evidence) {
    const d = await ctx.api(`/api/facts/evidence?id=${encodeURIComponent(state.evidence)}`);
    if (d.error) parts.push(problem(d));
    else {
      const checks = d.checks || [];
      parts.push(
        table(
          [t("Fait", "Fact"), t("Valeur", "Value")],
          [
            [t("Type", "Kind"), d.kind],
            [t("Format", "Format"), `${d.mime} · ${d.width || "?"}×${d.height || "?"} · ${d.size_bytes} o`],
            [t("Statut", "Status"), d.status],
            [t("Traitement", "Processing"), d.processing_status],
            [t("Reçue le", "Received on"), d.uploaded_at],
            [t("Position GPS dans le fichier", "GPS position in the file"), d.dates.has_gps ? t("oui", "yes") : t("non", "no")],
            [t("Champs EXIF", "EXIF fields"), (d.dates.exif_fields || []).join(", ") || "—"],
            [t("Niveau de force", "Strength level"), d.strength_level],
            [t("Zones masquées", "Masked areas"), Object.entries(d.redactions || {}).map(([k, v]) => `${k} ×${v}`).join(", ") || "—"],
            [t("Images semblables", "Similar images"), d.similar_count],
            [t("Déjà utilisée ailleurs", "Used elsewhere"), d.reused_elsewhere ? t("oui", "yes") : t("non", "no")],
            [t("Sources de lecture", "Reading sources"), (d.ocr.sources || []).join(", ")],
            [t("Éléments lus", "Items read"), Object.entries(d.ocr.counts || {}).map(([k, v]) => `${k} ${v}`).join(", ")],
          ],
        ),
        el("h3", { class: "sub-title", text: t("Contrôles du produit et du vendeur", "Product and seller checks") }),
        checks.length
          ? el(
              "div",
              { class: "checks" },
              ...checks.map((c) => el("div", { class: "check ok" }, el("span", { class: "st", text: c.kind || "" }), el("div", { class: "body" }, el("strong", { text: c.check }), el("p", { class: "hint mono", text: c.quote })))),
            )
          : el("p", { class: "hint", text: "—" }),
        el("h3", { class: "sub-title", text: t("Texte lu dans l'image (numéros masqués)", "Text read in the image (numbers hidden)") }),
        el("pre", { class: "copy-block", text: d.ocr.text || "—" }),
      );
      if (d.claim_id)
        parts.push(el("button", { class: "small ghost", type: "button", text: t("Histoire du litige", "Story of the dispute"), onclick: () => { state.claim = d.claim_id; sub = "story"; render(); } }));
    }
  }
  body.replaceChildren(...parts);
}

const SUBS = [
  ["numbers", ["Chiffres", "Numbers"], showNumbers],
  ["story", ["Histoire d'un litige", "Story of a dispute"], showStory],
  ["tier", ["Niveau d'une boutique", "A store's tier"], showTier],
  ["ai", ["Appels IA", "AI calls"], showAi],
  ["evidence", ["Preuve", "Evidence"], showEvidence],
];

async function render() {
  const t = ctx.t;
  tabs.replaceChildren(
    ...SUBS.map(([key, label]) =>
      ctx.el("button", { class: "secondary small", type: "button", "aria-pressed": String(sub === key), text: t(...label), onclick: () => { sub = key; render(); } }),
    ),
  );
  const fn = SUBS.find(([key]) => key === sub)[2];
  try {
    await fn();
  } catch (e) {
    body.replaceChildren(ctx.el("p", { class: "verdict bad", text: String(e.message || e) }));
  }
}

export async function mount(el, c) {
  root = el;
  ctx = c;
  if (!document.getElementById("facts-css")) document.head.append(ctx.el("link", { id: "facts-css", rel: "stylesheet", href: "/screens/facts.css" }));
  tabs = ctx.el("div", { class: "subtabs" });
  body = ctx.el("div", {});
  root.replaceChildren(tabs, body);
  await render();
}

export async function refresh() {
  await render();
}
