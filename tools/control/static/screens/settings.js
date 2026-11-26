let ctxRef = null;
let rootRef = null;
let rows = [];
let envInfo = null;
let query = "";
let apiError = "";

const SMS = ["console", "whatsapp", "android_gateway"];

export async function mount(root, ctx) {
  ctxRef = ctx;
  rootRef = root;
  await refresh();
}

export async function refresh() {
  const ctx = ctxRef;
  try {
    const data = await ctx.api("/api/settings");
    apiError = data.error || "";
    rows = data.rows || [];
  } catch (e) {
    apiError = "api_down";
    rows = [];
  }
  try {
    envInfo = await ctx.api("/api/settings/env");
  } catch (e) {
    envInfo = null;
  }
  render();
}

function render() {
  const { el, t } = ctxRef;
  rootRef.replaceChildren();
  const search = el("input", {
    type: "search",
    placeholder: t("Chercher un réglage…", "Search a setting…"),
    value: query,
    oninput: (e) => {
      query = e.target.value;
      renderList();
    },
  });
  rootRef.append(
    el("div", { class: "bar" }, search, el("button", { class: "secondary small", text: t("Actualiser", "Refresh"), onclick: refresh })),
  );
  rootRef.append(el("div", { id: "settings-list" }));
  rootRef.append(envSection());
  renderList();
}

function renderList() {
  const { el, t } = ctxRef;
  const box = rootRef.querySelector("#settings-list");
  box.replaceChildren();
  if (apiError) {
    const msg =
      apiError === "api_down"
        ? t("L'API ne répond pas. Démarrez-la, puis actualisez.", "The API does not answer. Start it, then refresh.")
        : t("L'API a refusé la demande : ", "The API refused the request: ") + apiError;
    box.append(el("div", { class: "hint", text: msg }));
    return;
  }
  const q = query.trim().toLowerCase();
  const shown = rows.filter((r) => !q || r.key.toLowerCase().includes(q));
  if (!shown.length) {
    box.append(el("div", { class: "hint", text: t("Aucun réglage trouvé.", "No setting found.") }));
    return;
  }
  const groups = new Map();
  for (const r of shown) {
    if (!groups.has(r.group)) groups.set(r.group, []);
    groups.get(r.group).push(r);
  }
  for (const [name, list] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    box.append(el("h3", { class: "sub-title", text: name }));
    for (const r of list) box.append(settingRow(r));
  }
}

function showValue(r) {
  return r.type === "list" || r.type === "dict" ? JSON.stringify(r.value, null, 2) : r.value;
}

function settingRow(r) {
  const { el, t, act, toast } = ctxRef;
  let input;
  let read;
  if (r.type === "bool") {
    input = el("input", { type: "checkbox" });
    input.checked = !!r.value;
    read = () => input.checked;
  } else if (r.type === "int" || r.type === "float") {
    input = el("input", { type: "number", step: r.type === "int" ? "1" : "any", value: String(r.value) });
    read = () => {
      if (input.value.trim() === "") throw new Error(t("Valeur vide.", "Empty value."));
      const n = Number(input.value);
      if (!Number.isFinite(n)) throw new Error(t("Nombre invalide.", "Invalid number."));
      if (r.type === "int" && !Number.isInteger(n)) throw new Error(t("Un nombre entier est attendu.", "A whole number is expected."));
      return n;
    };
  } else if (r.type === "list" || r.type === "dict") {
    input = el("textarea", { rows: "5", class: "mono" });
    input.value = showValue(r);
    read = () => {
      let v;
      try {
        v = JSON.parse(input.value);
      } catch (e) {
        throw new Error(t("JSON invalide.", "Invalid JSON."));
      }
      const isList = Array.isArray(v);
      const isDict = v !== null && typeof v === "object" && !isList;
      if (r.type === "list" && !isList) throw new Error(t("Une liste est attendue.", "A list is expected."));
      if (r.type === "dict" && !isDict) throw new Error(t("Un objet est attendu.", "An object is expected."));
      return v;
    };
  } else {
    input = el("input", { type: "text", value: String(r.value ?? "") });
    read = () => input.value;
  }
  const save = el("button", {
    class: "primary small",
    text: t("Enregistrer", "Save"),
    onclick: async () => {
      let value;
      try {
        value = read();
      } catch (e) {
        toast(e.message, true);
        return;
      }
      const out = await act(ctxRef.api("/api/settings/set", { key: r.key, value }), t("Réglage enregistré.", "Setting saved."));
      if (out && out.error) toast(out.error + (out.expected ? " (" + out.expected + ")" : ""), true);
      if (out && out.ok) await refresh();
    },
  });
  const reset = el("button", {
    class: "ghost small",
    text: t("Remettre la valeur par défaut", "Restore the default value"),
    onclick: async () => {
      if (!(await ctxRef.confirmBox(t("Remettre la valeur par défaut pour ", "Restore the default value for ") + r.key + " ?"))) return;
      const out = await act(ctxRef.api("/api/settings/reset", { key: r.key }), t("Valeur par défaut remise.", "Default value restored."));
      if (out && out.error) toast(out.error, true);
      if (out && out.ok) await refresh();
    },
  });
  const def = el("div", { class: "hint", text: t("Par défaut : ", "Default: ") + JSON.stringify(r.default) });
  const head = el("div", { class: "bar" }, el("code", { class: "mono", text: r.key }));
  if (r.overridden) head.append(el("span", { class: "chip", text: t("modifié", "overridden") }));
  return el("div", { class: "check info" }, head, input, def, el("div", { class: "bar" }, save, reset));
}

function envSection() {
  const { el, t } = ctxRef;
  const sec = el("div", {}, el("h3", { class: "sub-title", text: ".env" }));
  if (!envInfo || !envInfo.keys) {
    sec.append(el("div", { class: "hint", text: t("Fichier .env illisible.", "The .env file cannot be read.") }));
    return sec;
  }
  sec.append(
    el("div", { class: "hint", text: t("Seuls les noms sont affichés, jamais les valeurs.", "Only names are shown, never values.") }),
  );
  const sw = envInfo.switches || {};
  const smsSel = el("select", {});
  const opts = sw.SMS_PROVIDER === "other" ? ["other", ...SMS] : SMS;
  for (const o of opts) {
    const op = el("option", { value: o, text: o === "other" ? t("autre", "other") : o });
    if (o === sw.SMS_PROVIDER) op.selected = true;
    smsSel.append(op);
  }
  smsSel.onchange = async () => {
    if (smsSel.value === "other") return;
    await changeEnv("SMS_PROVIDER", smsSel.value);
  };
  const aiBox = el("input", { type: "checkbox" });
  aiBox.checked = sw.AI_ENABLED === "true";
  aiBox.onchange = async () => {
    await changeEnv("AI_ENABLED", aiBox.checked ? "true" : "false");
  };
  sec.append(
    el(
      "div",
      { class: "bar" },
      el("span", { class: "label", text: "SMS_PROVIDER" }),
      smsSel,
      el("span", { class: "sep" }),
      el("label", { class: "switch" }, aiBox, el("span", { text: "AI_ENABLED" })),
    ),
  );
  const list = el("div", { class: "bar" });
  for (const k of envInfo.keys) {
    list.append(
      el("span", { class: "chip mono", text: k.name + " : " + (k.set ? t("rempli", "set") : t("vide", "empty")) }),
    );
  }
  sec.append(list);
  return sec;
}

async function changeEnv(name, value) {
  const { t, act, toast, confirmBox, el } = ctxRef;
  const ok = await confirmBox(
    t(`Changer ${name} en « ${value} » dans le fichier .env ? Une copie du fichier est gardée avant.`, `Change ${name} to "${value}" in the .env file? A copy of the file is kept first.`),
  );
  if (!ok) {
    await refresh();
    return;
  }
  const out = await act(ctxRef.api("/api/settings/env", { name, value, confirm: true }), t("Fichier .env mis à jour.", ".env file updated."));
  if (out && out.error) toast(out.error, true);
  await refresh();
  if (out && out.ok) {
    const box = rootRef.querySelector("#settings-list");
    const go = el("button", {
      class: "primary small",
      text: t("Redémarrer l'API et le worker", "Restart the API and the worker"),
      onclick: async () => {
        await ctxRef.runAction({ type: "restart", arg: "api" });
        await ctxRef.runAction({ type: "restart", arg: "worker" });
        bar.remove();
      },
    });
    const bar = el("div", { class: "bar" }, el("span", { class: "hint", text: t("Le changement s'applique après un redémarrage.", "The change applies after a restart.") }), go);
    box.before(bar);
  }
}
