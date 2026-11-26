let ctx;
let diskBox;
let updBox;
let leakBox;
let hotBox;

const NAMES = {
  logs: ["Journaux du panneau", "Panel logs"],
  snapshots: ["Sauvegardes de la base (garde les 3 plus récentes)", "Database snapshots (keeps the 3 newest)"],
  scenes: ["Scènes de démo (garde les 3 plus récentes)", "Demo scenes (keeps the 3 newest)"],
  rehearsal: ["Répétitions", "Rehearsals"],
  recordings: ["Enregistrements", "Recordings"],
  tests: ["Journaux des tests", "Test logs"],
  phone: ["Fichiers du téléphone", "Phone files"],
  next_cache: ["Cache de build du site", "Website build cache"],
  expo: ["Dossier .expo du mobile", "Mobile .expo folder"],
  pytest_cache: ["Cache pytest", "pytest cache"],
  web_results: ["Résultats de test du site", "Website test results"],
  mobile_results: ["Résultats de test du mobile", "Mobile test results"],
  uv_cache: ["Cache uv (info seulement)", "uv cache (info only)"],
  pnpm_store: ["Stock pnpm (info seulement)", "pnpm store (info only)"],
};

const ERRORS = {
  confirm: ["Mot de confirmation incorrect.", "Wrong confirmation word."],
  bad_target: ["Dossier inconnu.", "Unknown folder."],
  frozen: ["Gel du jour de démo actif : cette action est bloquée.", "Demo-day freeze is on: this action is blocked."],
};

function size(n) {
  if (n === null || n === undefined) return "-";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let v = n;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(i ? 1 : 0)} ${units[i]}`;
}

async function cleanRow(row) {
  const name = NAMES[row.key] ? ctx.t(...NAMES[row.key]) : row.key;
  const keep = row.keep ? ctx.t(` Les ${row.keep} plus récents restent.`, ` The ${row.keep} newest stay.`) : "";
  const text = ctx.t(`Supprimer le contenu de « ${name} » ? Cela libère jusqu'à ${size(row.bytes)} et ne peut pas être annulé.${keep}`, `Delete the content of “${name}”? This frees up to ${size(row.bytes)} and cannot be undone.${keep}`);
  if (!(await ctx.typedConfirm(text, "NETTOYER"))) return;
  const res = await ctx.api("/api/laptop/clean", { target: row.key, confirm: "NETTOYER" });
  if (res.ok) ctx.toast(ctx.t(`Libéré : ${size(res.freed)}`, `Freed: ${size(res.freed)}`));
  else ctx.toast(ERRORS[res.error] ? ctx.t(...ERRORS[res.error]) : String(res.error), true);
  await loadDisk();
}

async function loadDisk() {
  const d = await ctx.api("/api/laptop/disk");
  diskBox.replaceChildren();
  const rows = d.rows.map((r) =>
    ctx.el(
      "tr",
      {},
      ctx.el("td", { text: NAMES[r.key] ? ctx.t(...NAMES[r.key]) : r.key }),
      ctx.el("td", {}, ctx.el("code", { class: "copy small", onclick: () => ctx.copyText(r.path), text: r.path })),
      ctx.el("td", { class: "mono", text: size(r.bytes) }),
      ctx.el("td", {}, r.deletable ? ctx.el("button", { class: "secondary small", text: ctx.t("Nettoyer", "Clean"), onclick: () => cleanRow(r) }) : ctx.el("span", { class: "hint", text: ctx.t("Non supprimable ici", "Not deletable here") })),
    ),
  );
  const head = ctx.el("tr", {}, ...[["Dossier", "Folder"], ["Chemin", "Path"], ["Taille", "Size"], ["", ""]].map(([fr, en]) => ctx.el("th", { text: fr ? ctx.t(fr, en) : "" })));
  diskBox.append(
    ctx.el("p", { class: "verdict good", text: ctx.t("Espace libre : ", "Free space: ") + size(d.free) }),
    ctx.el("table", { class: "journal" }, ctx.el("thead", {}, head), ctx.el("tbody", {}, ...rows)),
  );
  if (d.docker) {
    diskBox.append(
      ctx.el("div", { class: "sub-title", text: ctx.t("Docker (info seulement)", "Docker (info only)") }),
      ctx.el("table", { class: "journal" }, ctx.el("tbody", {}, ...d.docker.map((r) => ctx.el("tr", {}, ctx.el("td", { text: String(r.type) }), ctx.el("td", { class: "mono", text: String(r.size) }), ctx.el("td", { class: "mono", text: String(r.reclaimable) }))))),
    );
  }
}

function listBlock(title, part) {
  const box = ctx.el("div", {}, ctx.el("div", { class: "sub-title", text: title }));
  if (part.missing) box.append(ctx.el("p", { class: "hint", text: ctx.t("Outil introuvable.", "Tool not found.") }));
  else if (part.offline) box.append(ctx.el("p", { class: "hint", text: ctx.t("Impossible de vérifier : pas de connexion ?", "Could not check: no connection?") }));
  else if (!part.items.length) box.append(ctx.el("p", { class: "hint", text: ctx.t("Tout est à jour.", "Everything is up to date.") }));
  else {
    const rows = part.items.map((i) => ctx.el("tr", {}, ctx.el("td", { class: "mono", text: i.name }), ctx.el("td", { class: "mono", text: String(i.current) }), ctx.el("td", { class: "mono", text: String(i.latest) })));
    box.append(ctx.el("table", { class: "journal" }, ctx.el("tbody", {}, ...rows)));
  }
  return box;
}

async function checkUpdates() {
  updBox.replaceChildren(ctx.el("p", { class: "hint", text: ctx.t("Recherche en cours...", "Checking...") }));
  const r = await ctx.api("/api/laptop/updates");
  updBox.replaceChildren(listBlock("Backend (uv)", r.backend), listBlock(ctx.t("Site (pnpm)", "Website (pnpm)"), r.frontend), listBlock(ctx.t("Mobile (pnpm)", "Mobile (pnpm)"), r.mobile));
}

async function checkLeaks() {
  leakBox.replaceChildren(ctx.el("p", { class: "hint", text: ctx.t("Vérification en cours...", "Checking...") }));
  const r = await ctx.api("/api/laptop/leaks");
  leakBox.replaceChildren();
  if (!r.ok) {
    leakBox.append(ctx.el("p", { class: "hint", text: ctx.t("Le site ne répond pas sur le port 3000.", "The website does not answer on port 3000.") }));
    return;
  }
  leakBox.append(ctx.el("p", { class: "verdict " + (r.total ? "bad" : "good"), text: r.total ? ctx.t(`${r.total} numéro(s) trouvé(s) sur ${r.pages.length} pages.`, `${r.total} number(s) found on ${r.pages.length} pages.`) : ctx.t(`Aucun numéro sur ${r.pages.length} pages.`, `No number on ${r.pages.length} pages.`) }));
  for (const p of r.pages) {
    leakBox.append(ctx.el("div", { class: "bar" }, ctx.el("code", { text: p.page }), ctx.el("span", { class: "hint", text: p.status === null ? ctx.t("injoignable", "unreachable") : `HTTP ${p.status}, ${p.matches}` })));
    for (const f of p.findings) leakBox.append(ctx.el("div", { class: "mono small bad", text: f.excerpt + (f.demo_number ? ctx.t("  (numéro de démo)", "  (demo number)") : "") }));
  }
}

async function loadHotspot() {
  const h = await ctx.api("/api/laptop/hotspot");
  hotBox.replaceChildren();
  for (const line of h.guide[ctx.lang()] || h.guide.fr) hotBox.append(ctx.el("p", {}, ...ctx.richText(line)));
  hotBox.append(ctx.el("div", { class: "sub-title", text: ctx.t("Cartes réseau (nmcli device)", "Network devices (nmcli device)") }), ctx.el("pre", { class: "log", text: h.available ? h.devices : ctx.t("nmcli indisponible.", "nmcli not available.") }));
}

export async function mount(root, c) {
  ctx = c;
  diskBox = ctx.el("div");
  updBox = ctx.el("div");
  leakBox = ctx.el("div");
  hotBox = ctx.el("div");
  root.append(
    ctx.el("div", { class: "sub-title", text: ctx.t("Disque", "Disk") }),
    diskBox,
    ctx.el("div", { class: "sub-title", text: ctx.t("Mises à jour", "Updates") }),
    ctx.el("p", { class: "hint", text: ctx.t("La recherche peut utiliser internet. Rien n'est installé automatiquement.", "The check may use the internet. Nothing is installed automatically.") }),
    ctx.el("div", { class: "bar" }, ctx.el("button", { class: "secondary", text: ctx.t("Chercher les mises à jour", "Check for updates"), onclick: checkUpdates })),
    updBox,
    ctx.el("div", { class: "sub-title", text: ctx.t("Fuites de numéros", "Phone number leaks") }),
    ctx.el("p", { class: "hint", text: ctx.t("Lit les pages publiques du site sans connexion et cherche des numéros de téléphone. Les numéros ne sont jamais affichés en entier.", "Reads the site's public pages without signing in and looks for phone numbers. Numbers are never shown in full.") }),
    ctx.el("div", { class: "bar" }, ctx.el("button", { class: "secondary", text: ctx.t("Vérifier les fuites", "Check for leaks"), onclick: checkLeaks })),
    leakBox,
    ctx.el("div", { class: "sub-title", text: ctx.t("Salle sans Wi-Fi", "Room without Wi-Fi") }),
    hotBox,
  );
  await Promise.all([loadDisk(), loadHotspot()]);
}

export async function refresh() {
  await Promise.all([loadDisk(), loadHotspot()]);
}
