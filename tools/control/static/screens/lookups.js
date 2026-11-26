let ctxRef = null;
let rootRef = null;
let tables = [];
let current = "";
let rows = [];
let added = [];
let removed = new Set();
let result = null;
let message = "";

export async function mount(root, ctx) {
  ctxRef = ctx;
  rootRef = root;
  await refresh();
}

export async function refresh() {
  const ctx = ctxRef;
  try {
    const data = await ctx.api("/api/lookups");
    message = data.error ? data.message : "";
    tables = data.tables || [];
  } catch (e) {
    tables = [];
    message = { fr: "Le panneau ne répond pas.", en: "The panel does not answer." };
  }
  if (!tables.some((x) => x.table === current)) current = tables.length ? tables[0].table : "";
  await loadRows();
}

async function loadRows() {
  rows = [];
  added = [];
  removed = new Set();
  result = null;
  if (current) {
    try {
      const data = await ctxRef.api("/api/lookups/rows?table=" + encodeURIComponent(current));
      rows = data.rows || [];
    } catch (e) {
      rows = [];
    }
  }
  render();
}

function columns() {
  const found = tables.find((x) => x.table === current);
  return found ? found.columns : [];
}

function body() {
  return { table: current, add: added, remove: Array.from(removed) };
}

function show(value) {
  if (value === null || value === undefined) return "";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

function render() {
  const { el, t, pick } = ctxRef;
  rootRef.replaceChildren();
  rootRef.append(
    el("p", {
      class: "hint",
      text: t(
        "Cette page écrit un fichier de migration dans backend/alembic/versions. Relisez-le, appliquez-le (Base de données › Mettre à jour), puis versionnez-le (commit).",
        "This page writes a migration file in backend/alembic/versions. Review it, apply it (Database › Update), then commit it.",
      ),
    }),
  );
  if (message) rootRef.append(el("p", { class: "hint", text: pick(message) }));
  const select = el(
    "select",
    {
      onchange: (e) => {
        current = e.target.value;
        loadRows();
      },
    },
    ...tables.map((x) => el("option", { value: x.table, text: x.table + " (" + x.count + ")" })),
  );
  select.value = current;
  rootRef.append(
    el("div", { class: "bar" }, el("span", { class: "label", text: t("Liste", "List") }), select, el("button", { class: "secondary small", text: t("Actualiser", "Refresh"), onclick: refresh })),
  );
  if (!current) return;
  rootRef.append(rowsTable());
  rootRef.append(addForm());
  rootRef.append(actions());
  if (result) rootRef.append(resultBox());
}

function rowsTable() {
  const { el, t } = ctxRef;
  const cols = columns();
  const head = el("tr", {}, el("th", { text: t("Retirer", "Remove") }), ...cols.map((c) => el("th", { text: c.name })));
  const lines = rows.map((r) =>
    el(
      "tr",
      { class: removed.has(r.code) ? "bad" : "" },
      el(
        "td",
        {},
        el("input", {
          type: "checkbox",
          checked: removed.has(r.code),
          onchange: (e) => {
            if (e.target.checked) removed.add(r.code);
            else removed.delete(r.code);
            result = null;
            render();
          },
        }),
      ),
      ...cols.map((c) => el("td", { class: "mono", text: show(r[c.name]) })),
    ),
  );
  return el("table", { class: "journal" }, el("thead", {}, head), el("tbody", {}, ...lines));
}

function addForm() {
  const { el, t } = ctxRef;
  const box = el("div", { class: "bar" });
  const inputs = {};
  for (const c of columns()) {
    const required = !c.nullable && !c.has_default;
    const input = el("input", {
      type: "text",
      placeholder: c.name + (required ? " *" : "") + " (" + c.type + ")",
    });
    inputs[c.name] = input;
    box.append(input);
  }
  box.append(
    el("button", {
      class: "secondary small",
      text: t("Ajouter la ligne", "Add the row"),
      onclick: () => {
        const row = {};
        for (const [name, input] of Object.entries(inputs)) row[name] = input.value;
        added.push(row);
        result = null;
        render();
      },
    }),
  );
  const list = added.map((r, i) =>
    el(
      "div",
      { class: "bar" },
      el("code", { class: "mono", text: JSON.stringify(Object.fromEntries(Object.entries(r).filter(([, v]) => v !== ""))) }),
      el("button", {
        class: "ghost small",
        text: t("Enlever", "Take out"),
        onclick: () => {
          added.splice(i, 1);
          result = null;
          render();
        },
      }),
    ),
  );
  return el("div", {}, el("div", { class: "sub-title", text: t("Lignes à ajouter", "Rows to add") }), box, ...list);
}

function actions() {
  const { el, t } = ctxRef;
  return el(
    "div",
    { class: "bar" },
    el("button", { class: "primary", text: t("Aperçu de la migration", "Migration preview"), onclick: preview }),
    result && result.ok
      ? el("button", { class: "secondary", text: t("Écrire la migration", "Write the migration"), onclick: write })
      : el("span"),
  );
}

async function preview() {
  const { api, toast, pick } = ctxRef;
  try {
    result = await api("/api/lookups/preview", body());
  } catch (e) {
    result = null;
    toast(String(e.message || e), true);
    return;
  }
  if (!result.ok) {
    toast(pick(result.message), true);
    result = null;
  }
  render();
}

function resultBox() {
  const { el, t, pick } = ctxRef;
  const parts = [el("div", { class: "sub-title", text: result.file_name })];
  for (const w of result.warnings || []) parts.push(el("div", { class: "check warn" }, el("div", { class: "body", text: pick(w) })));
  parts.push(el("pre", { class: "mono", text: result.text }));
  parts.push(
    el("p", {
      class: "hint",
      text: t(
        "Le fichier sera écrit dans backend/alembic/versions : il doit être relu et versionné.",
        "The file will be written in backend/alembic/versions: it must be reviewed and committed.",
      ),
    }),
  );
  return el("div", {}, ...parts);
}

async function write() {
  const { api, typedConfirm, t, toast, pick } = ctxRef;
  const ok = await typedConfirm(
    t(
      "Écrire " + result.file_name + " dans backend/alembic/versions ? Relisez-le puis versionnez-le.",
      "Write " + result.file_name + " in backend/alembic/versions? Review it, then commit it.",
    ),
    "MIGRATION",
  );
  if (!ok) return;
  let res;
  try {
    res = await api("/api/lookups/write", { ...body(), file_name: result.file_name, confirm: "MIGRATION" });
  } catch (e) {
    toast(String(e.message || e), true);
    return;
  }
  if (!res.ok) {
    toast(pick(res.message), true);
    return;
  }
  toast(res.path + " — " + res.next);
  await loadRows();
}
