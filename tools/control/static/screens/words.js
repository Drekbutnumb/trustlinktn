let ctxRef = null;
let rootRef = null;
let state = { q: "", ns: "", missing: false, page: 1 };
let data = null;
let pollTimer = null;

const LANGS = ["fr", "ar", "en"];

export async function mount(root, ctx) {
  ctxRef = ctx;
  rootRef = root;
  await refresh();
}

export async function refresh() {
  await load();
  await loadRun();
}

async function load() {
  const { api } = ctxRef;
  const qs = new URLSearchParams({ q: state.q, ns: state.ns, missing: state.missing ? "1" : "", page: String(state.page) });
  try {
    data = await api("/api/words?" + qs.toString());
  } catch (e) {
    data = null;
  }
  render();
}

function render() {
  const { el, t } = ctxRef;
  rootRef.replaceChildren();
  if (!data) {
    rootRef.append(el("p", { class: "hint", text: t("Les mots ne sont pas lisibles pour le moment.", "The words cannot be read right now.") }));
    return;
  }
  const search = el("input", {
    type: "search",
    placeholder: t("Chercher une clé ou un texte…", "Search a key or a text…"),
    value: state.q,
    onkeydown: (e) => {
      if (e.key === "Enter") {
        state.q = e.target.value;
        state.page = 1;
        load();
      }
    },
  });
  const nsSelect = el(
    "select",
    {
      onchange: (e) => {
        state.ns = e.target.value;
        state.page = 1;
        load();
      },
    },
    el("option", { value: "", text: t("Tous les groupes", "All groups") }),
    ...data.namespaces.map((n) => el("option", { value: n, text: n })),
  );
  nsSelect.value = state.ns;
  const missingBox = el("input", {
    type: "checkbox",
    onchange: (e) => {
      state.missing = e.target.checked;
      state.page = 1;
      load();
    },
  });
  missingBox.checked = state.missing;
  const counts = data.missing_counts;
  rootRef.append(
    el(
      "div",
      { class: "bar" },
      search,
      nsSelect,
      el("label", {}, missingBox, " ", t("Seulement les manquants", "Missing only")),
      el("button", { class: "secondary small", text: t("Actualiser", "Refresh"), onclick: refresh }),
    ),
    el(
      "div",
      { class: "bar" },
      ...LANGS.map((l) => el("span", { class: "chip mono", text: `${l}: ${counts[l]} ${t("manquants", "missing")}` })),
      el("span", { class: "hint", text: `${data.total} ${t("lignes", "rows")}` }),
    ),
    tableBox(),
    pager(),
    stepsBox(),
  );
  paintRun();
}

function tableBox() {
  const { el, t } = ctxRef;
  const head = el(
    "tr",
    {},
    el("th", { text: t("Clé", "Key") }),
    ...LANGS.map((l) => el("th", { text: l.toUpperCase() })),
  );
  const body = data.rows.map((r) =>
    el(
      "tr",
      {},
      el("td", { class: "mono", text: r.key }),
      ...LANGS.map((l) => el("td", {}, cell(r, l))),
    ),
  );
  if (!body.length) body.push(el("tr", {}, el("td", { colspan: "4", class: "hint", text: t("Aucun résultat.", "No result.") })));
  return el("table", { class: "journal" }, el("thead", {}, head), el("tbody", {}, ...body));
}

function cell(row, lang) {
  const { el, t } = ctxRef;
  const input = el("textarea", { rows: "1", class: "mono", value: row[lang] });
  input.value = row[lang];
  if (lang === "ar") input.setAttribute("dir", "rtl");
  input.style.width = "100%";
  input.style.minWidth = "14em";
  if (row.missing.includes(lang)) input.style.borderColor = "var(--red)";
  const status = el("span", { class: "hint", text: "" });
  let saved = row[lang];
  const save = async () => {
    if (input.value === saved) return;
    status.textContent = "…";
    try {
      const res = await ctxRef.api("/api/words/set", { key: row.key, lang, value: input.value });
      if (res && res.ok) {
        saved = input.value;
        status.textContent = t("enregistré", "saved");
        input.style.borderColor = input.value.trim() ? "" : "var(--red)";
        if (input.value.trim()) row.missing = row.missing.filter((x) => x !== lang);
      } else {
        status.textContent = t("échec", "failed") + (res && res.error ? ` (${res.error})` : "");
      }
    } catch (e) {
      status.textContent = t("échec", "failed");
    }
  };
  input.addEventListener("blur", save);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      input.blur();
    }
  });
  return el("div", {}, input, status);
}

function pager() {
  const { el, t } = ctxRef;
  return el(
    "div",
    { class: "bar" },
    el("button", {
      class: "secondary small",
      text: t("Précédent", "Previous"),
      disabled: data.page <= 1,
      onclick: () => {
        state.page = data.page - 1;
        load();
      },
    }),
    el("span", { class: "hint", text: `${data.page} / ${data.pages}` }),
    el("button", {
      class: "secondary small",
      text: t("Suivant", "Next"),
      disabled: data.page >= data.pages,
      onclick: () => {
        state.page = data.page + 1;
        load();
      },
    }),
  );
}

function stepsBox() {
  const { el, t } = ctxRef;
  const steps = [
    ["merge", t("1. Fusionner", "1. Merge"), t("Rassemble les mots des fonctionnalités du site dans fr / ar / en.json. À lancer après avoir ajouté des mots dans une fonctionnalité.", "Gathers the feature words of the website into fr / ar / en.json. Run it after adding words to a feature.")],
    ["sync", t("2. Synchroniser l'app", "2. Sync the app"), t("Copie dans l'application téléphone les mots du site. À lancer après avoir modifié les mots ci-dessus.", "Copies the website words into the phone app. Run it after editing the words above.")],
    ["words", t("3. Mots de l'app", "3. App words"), t("Fusionne les mots propres à l'application téléphone. À lancer après la synchronisation.", "Merges the words that belong only to the phone app. Run it after the sync.")],
    ["check", t("4. Vérifier le site", "4. Check the website"), t("Lance les contrôles du site (types, style, tests). À lancer à la fin pour voir que tout tient.", "Runs the website checks (types, style, tests). Run it last to see that everything holds.")],
  ];
  return el(
    "div",
    { id: "words-steps" },
    el("div", { class: "sub-title", text: t("Après vos changements", "After your changes") }),
    el("div", { class: "hint", text: t("Une seule étape à la fois, dans cet ordre.", "One step at a time, in this order.") }),
    ...steps.map(([key, label, text]) =>
      el(
        "div",
        { class: "bar" },
        el("button", { class: "secondary small", text: label, onclick: () => runStep(key) }),
        el("span", { class: "hint", text }),
      ),
    ),
    el("div", { id: "words-run" }),
  );
}

async function runStep(step) {
  const { act } = ctxRef;
  const res = await act(ctxRef.api("/api/words/run", { step }));
  if (res && res.ok === false && res.error === "busy") ctxRef.toast(ctxRef.t("Une étape tourne déjà.", "A step is already running."), true);
  else if (res && res.ok === false && res.error === "frozen") ctxRef.toast(ctxRef.pick(res.message), true);
  await loadRun();
}

let lastRun = null;

async function loadRun() {
  try {
    const res = await ctxRef.api("/api/words/run");
    lastRun = res.run;
  } catch (e) {
    lastRun = null;
  }
  paintRun();
  clearTimeout(pollTimer);
  if (lastRun && lastRun.running) pollTimer = setTimeout(loadRun, 1500);
}

function paintRun() {
  const { el, t } = ctxRef;
  const box = rootRef && rootRef.querySelector("#words-run");
  if (!box) return;
  box.replaceChildren();
  if (!lastRun) return;
  const state2 = lastRun.running ? t("en cours…", "running…") : `${t("code de sortie", "exit code")} ${lastRun.code}`;
  box.append(
    el(
      "div",
      { class: "bar" },
      el("span", { class: "verdict " + (lastRun.running ? "" : lastRun.code === 0 ? "good" : "bad"), text: `${lastRun.step}: ${state2}` }),
      el("code", { class: "mono", text: lastRun.cmd.join(" ") }),
    ),
    el("pre", { class: "mono", text: (lastRun.lines || []).join("\n") }),
  );
}
