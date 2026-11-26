const KINDS = [
  ["all", "Tous", "All"],
  ["buyer", "Acheteurs", "Buyers"],
  ["store", "Boutiques", "Stores"],
  ["staff", "Personnel", "Staff"],
  ["delivery", "Livraison", "Delivery"],
  ["number", "Numéros", "Numbers"],
];

const GROUP = { buyer: "buyer", store: "store", moderator: "staff", admin: "staff", carrier_rep: "delivery", number: "number" };

let state = { rows: [], kind: "all", text: "", error: null };
let ctxRef = null;
let listEl = null;
let chipsEl = null;

function groupOf(p) {
  return p.staff ? "staff" : GROUP[p.kind] || p.kind;
}

async function showCodes(p, box, btn) {
  const { el, t } = ctxRef;
  btn.disabled = true;
  try {
    const msgs = await ctxRef.api(`/api/accounts/inbox?key=${encodeURIComponent(p.key)}&limit=5`);
    box.replaceChildren();
    if (!Array.isArray(msgs)) {
      box.append(el("div", { class: "hint", text: t("Boîte indisponible.", "Inbox unavailable.") }));
    } else if (!msgs.length) {
      box.append(el("div", { class: "hint", text: t("Aucun message.", "No messages.") }));
    } else {
      for (const m of msgs) {
        box.append(
          el(
            "div",
            { class: "line" },
            el("span", { class: "mono", text: m.at || "" }),
            " ",
            el("span", { class: "tag", text: m.channel || "" }),
            " ",
            el("span", { class: "mono", text: m.text || "" }),
          ),
        );
      }
    }
  } catch (e) {
    box.replaceChildren(el("div", { class: "hint", text: t("Boîte indisponible.", "Inbox unavailable.") }));
  } finally {
    btn.disabled = false;
  }
}

function card(p) {
  const { el, t } = ctxRef;
  const codes = el("div", { class: "detail" });
  const codesBtn = el("button", { class: "ghost small", text: t("Derniers codes", "Latest codes") });
  codesBtn.onclick = () => showCodes(p, codes, codesBtn);
  const acts = [];
  if (p.open_url) {
    acts.push(
      el("button", {
        class: "primary small",
        text: t(`Ouvrir le site en tant que ${p.label}`, `Open the site as ${p.label}`),
        onclick: () => window.open(p.open_url, "_blank", "noopener"),
      }),
    );
  }
  acts.push(
    el("button", {
      class: "secondary small",
      text: t("Copier le pseudo", "Copy nickname"),
      onclick: () => ctxRef.copyText(p.nickname || p.key),
    }),
    codesBtn,
  );
  return el(
    "div",
    { class: "card" },
    el(
      "div",
      { class: "card-head" },
      el("b", { text: p.label }),
      " ",
      el("span", { class: "tag", text: p.kind }),
      " ",
      el("span", { class: "chip", text: p.role || "" }),
      " ",
      el("span", { class: "mono", text: p.key }),
    ),
    el("div", { class: "card-actions" }, ...acts),
    codes,
  );
}

function draw() {
  const { el, t } = ctxRef;
  listEl.replaceChildren();
  chipsEl.replaceChildren(
    ...KINDS.map(([k, fr, en]) =>
      el("button", {
        class: state.kind === k ? "primary small" : "ghost small",
        text: t(fr, en),
        onclick: () => {
          state.kind = k;
          draw();
        },
      }),
    ),
  );
  if (state.error) {
    listEl.append(el("div", { class: "hint", text: t("L'application ne répond pas.", "The app is not answering.") }));
    return;
  }
  const s = state.text.trim().toLowerCase();
  const rows = state.rows.filter(
    (p) =>
      (state.kind === "all" || groupOf(p) === state.kind) &&
      (!s || `${p.label} ${p.key} ${p.role}`.toLowerCase().includes(s)),
  );
  if (!rows.length) listEl.append(el("div", { class: "hint", text: t("Aucun compte.", "No accounts.") }));
  for (const p of rows) listEl.append(card(p));
}

async function load() {
  try {
    const out = await ctxRef.api("/api/accounts");
    if (Array.isArray(out)) {
      state.rows = out;
      state.error = null;
    } else {
      state.error = out && out.error ? out.error : "error";
    }
  } catch (e) {
    state.error = "error";
  }
  draw();
}

export async function mount(root, ctx) {
  ctxRef = ctx;
  const { el, t } = ctx;
  const search = el("input", {
    type: "search",
    placeholder: t("Rechercher", "Search"),
    oninput: (e) => {
      state.text = e.target.value;
      draw();
    },
  });
  chipsEl = el("div", { class: "bar" });
  listEl = el("div", { class: "cards" });
  root.append(
    el("div", { class: "hint", text: t("Le mot de passe démo du personnel est dans backend/app/demo/personas.py.", "The demo staff password is in backend/app/demo/personas.py.") }),
    el("div", { class: "bar" }, chipsEl, search),
    listEl,
  );
  await load();
}

export async function refresh() {
  await load();
}
