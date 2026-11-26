let ctxRef = null;
let rootRef = null;
let tab = "map";
let questions = [];
let topics = [];
let mapData = null;
let pieces = {};
let selected = null;
let query = "";
let cur = null;
let revealed = false;

const SVG = "http://www.w3.org/2000/svg";

function svg(tag, attrs, ...kids) {
  const n = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (k === "text") n.textContent = v;
    else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
    else n.setAttribute(k, v);
  }
  for (const c of kids) if (c) n.append(c);
  return n;
}

export async function mount(root, ctx) {
  ctxRef = ctx;
  rootRef = root;
  if (!document.getElementById("prep-css")) document.head.append(ctx.el("link", { id: "prep-css", rel: "stylesheet", href: "/screens/prep.css" }));
  await refresh();
}

export async function refresh() {
  const ctx = ctxRef;
  try {
    const data = await ctx.api("/api/prep/questions");
    questions = data.questions || [];
    topics = data.topics || [];
  } catch (e) {
    questions = [];
  }
  try {
    mapData = await ctx.api("/api/prep/map");
  } catch (e) {
    mapData = null;
  }
  try {
    const st = await ctx.api("/api/state");
    pieces = {};
    for (const p of st.pieces || []) pieces[p.key] = p.state;
  } catch (e) {
    pieces = {};
  }
  render();
}

function render() {
  const { el, t } = ctxRef;
  rootRef.replaceChildren();
  const tabs = [
    ["map", t("Carte de l'architecture", "Architecture map")],
    ["questions", t("Questions", "Questions")],
    ["cards", t("Cartes", "Cards")],
  ];
  rootRef.append(
    el(
      "div",
      { class: "subtabs" },
      ...tabs.map(([k, label]) =>
        el("button", {
          type: "button",
          class: "secondary",
          "aria-pressed": String(tab === k),
          text: label,
          onclick: () => {
            tab = k;
            render();
          },
        }),
      ),
    ),
  );
  if (tab === "map") rootRef.append(renderMap());
  else if (tab === "questions") rootRef.append(renderQuestions());
  else rootRef.append(renderCards());
}

function renderMap() {
  const { el, t, pick } = ctxRef;
  const wrap = el("div");
  if (!mapData) {
    wrap.append(el("p", { class: "hint", text: t("Carte indisponible.", "Map unavailable.") }));
    return wrap;
  }
  const byKey = Object.fromEntries(mapData.boxes.map((b) => [b.key, b]));
  const s = mapData.size;
  const g = svg("svg", { class: "prep-svg", viewBox: `0 0 ${s.w} ${s.h}`, role: "img", "aria-label": t("Architecture", "Architecture") });
  g.append(svg("defs", {}, svg("marker", { id: "prep-head", viewBox: "0 0 10 10", refX: "9", refY: "5", markerWidth: "7", markerHeight: "7", orient: "auto" }, svg("path", { d: "M0 0 L10 5 L0 10 z", class: "prep-head" }))));
  const edge = (b, toward) => {
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const dx = toward.x + toward.w / 2 - cx;
    const dy = toward.y + toward.h / 2 - cy;
    const k = Math.min(dx ? b.w / 2 / Math.abs(dx) : Infinity, dy ? b.h / 2 / Math.abs(dy) : Infinity);
    return [cx + dx * k, cy + dy * k];
  };
  for (const a of mapData.arrows) {
    const f = byKey[a.from];
    const to = byKey[a.to];
    if (!f || !to) continue;
    const [x1, y1] = edge(f, to);
    const [x2, y2] = edge(to, f);
    g.append(svg("line", { class: "prep-arrow", x1, y1, x2, y2, "marker-end": "url(#prep-head)" }));
    g.append(svg("text", { class: "prep-alabel", x: (x1 + x2) / 2 + 4, y: (y1 + y2) / 2 - 4, text: pick(a.label) }));
  }
  for (const b of mapData.boxes) {
    const st = b.piece ? pieces[b.piece] || "stopped" : "none";
    const open = () => {
      selected = b.key;
      render();
    };
    const node = svg(
      "g",
      { class: `prep-box ${st}${selected === b.key ? " sel" : ""}`, tabindex: "0", role: "button", "aria-label": pick(b.label), onclick: open, onkeydown: (e) => (e.key === "Enter" || e.key === " ") && open() },
      svg("rect", { x: b.x, y: b.y, width: b.w, height: b.h, rx: 10 }),
      svg("text", { x: b.x + 10, y: b.y + 24, text: pick(b.label) }),
      svg("text", { class: "sub", x: b.x + 10, y: b.y + 44, text: b.piece ? st : t("hors panneau", "not in panel") }),
    );
    g.append(node);
  }
  wrap.append(g);
  const b = byKey[selected];
  if (b) {
    wrap.append(
      el(
        "div",
        { class: "prep-info" },
        el("div", { class: "sub-title", text: pick(b.label) }),
        el("p", {}, t("Dossier : ", "Folder: "), el("code", { class: "mono", text: b.folder })),
        el("p", {}, t("Page de l'atlas : ", "Atlas page: "), el("code", { class: "mono", text: b.atlas })),
        b.piece
          ? el("p", {}, t("État : ", "State: "), el("span", { class: "tag", text: pieces[b.piece] || "?" }), " ", el("button", { class: "small secondary", type: "button", text: t("Journaux", "Logs"), onclick: () => ctxRef.openLogs(b.piece) }))
          : el("p", { class: "hint", text: t("Pas de processus géré par le panneau.", "No process managed by the panel.") }),
      ),
    );
  } else {
    wrap.append(el("p", { class: "hint", text: t("Cliquez sur une boîte pour voir son dossier.", "Click a box to see its folder.") }));
  }
  return wrap;
}

function topicName(k) {
  const { t } = ctxRef;
  const names = {
    product: t("Produit", "Product"),
    privacy: t("Vie privée", "Privacy"),
    ai: "IA",
    architecture: t("Architecture", "Architecture"),
    security: t("Sécurité", "Security"),
    data: t("Données", "Data"),
    demo: t("Démo", "Demo"),
    limits: t("Limites", "Limits"),
  };
  return names[k] || k;
}

function renderQuestions() {
  const { el, t, pick } = ctxRef;
  const wrap = el("div");
  const list = el("div");
  const search = el("input", {
    type: "search",
    placeholder: t("Chercher une question…", "Search a question…"),
    value: query,
    oninput: (e) => {
      query = e.target.value;
      fill();
    },
  });
  const add = el("button", { class: "primary small", type: "button", text: t("Nouvelle question", "New question"), onclick: addQuestion });
  wrap.append(el("div", { class: "bar" }, search, add), list);
  const fill = () => {
    list.replaceChildren();
    const needle = query.trim().toLowerCase();
    for (const topic of topics) {
      const rows = questions.filter((q) => q.topic === topic && (!needle || (pick(q.q) + " " + pick(q.a)).toLowerCase().includes(needle)));
      if (!rows.length) continue;
      list.append(el("div", { class: "sub-title", text: `${topicName(topic)} (${rows.length})` }));
      for (const q of rows) list.append(questionCard(q));
    }
  };
  fill();
  return wrap;
}

function questionCard(q) {
  const { el, t, pick, lang } = ctxRef;
  const ta = el("textarea", { "aria-label": t("Réponse", "Answer") });
  ta.value = pick(q.a);
  const save = el("button", {
    class: "small primary",
    type: "button",
    text: t("Enregistrer", "Save"),
    onclick: async () => {
      const res = await ctxRef.act(ctxRef.api("/api/prep/answer", { id: q.id, a: { ...q.a, [lang()]: ta.value } }), t("Réponse enregistrée.", "Answer saved."));
      if (res && res.ok) await refresh();
    },
  });
  return el(
    "div",
    { class: "prep-q" },
    el("strong", { text: pick(q.q) }),
    " ",
    q.draft ? el("span", { class: "tag", text: t("brouillon", "draft") }) : null,
    ta,
    el("div", { class: "bar" }, save, q.source ? el("span", { class: "hint mono", text: q.source }) : null),
  );
}

async function addQuestion() {
  const { t, lang } = ctxRef;
  const text = window.prompt(t("Votre question :", "Your question:"));
  if (!text || !text.trim()) return;
  const res = await ctxRef.act(ctxRef.api("/api/prep/new", { q: { [lang()]: text.trim() }, a: { [lang()]: "" }, topic: "product" }), t("Question ajoutée.", "Question added."));
  if (res && res.ok) await refresh();
}

function pickCard() {
  const rows = [...questions].sort((a, b) => a.card.box - b.card.box || (a.card.last || 0) - (b.card.last || 0));
  const first = rows[0];
  if (!first) return null;
  if (cur && first.id === cur && rows[1]) return rows[1];
  return first;
}

function renderCards() {
  const { el, t, pick } = ctxRef;
  const wrap = el("div");
  const counts = [1, 2, 3, 4, 5].map((n) => questions.filter((q) => q.card.box === n).length);
  wrap.append(el("div", { class: "prep-boxes" }, ...counts.map((c, i) => el("span", { class: "chip", text: `${t("Boîte", "Box")} ${i + 1} : ${c}` }))));
  const q = pickCard();
  if (!q) {
    wrap.append(el("p", { class: "hint", text: t("Aucune question.", "No questions.") }));
    return wrap;
  }
  cur = q.id;
  const card = el("div", { class: "prep-card" }, el("span", { class: "tag", text: topicName(q.topic) }), el("div", { class: "qtext", text: pick(q.q) }));
  if (!revealed) {
    card.append(
      el("button", {
        class: "primary",
        type: "button",
        text: t("Voir la réponse", "Show the answer"),
        onclick: () => {
          revealed = true;
          render();
        },
      }),
    );
  } else {
    const rate = async (knew) => {
      await ctxRef.act(ctxRef.api("/api/prep/review", { id: q.id, knew }));
      revealed = false;
      await refresh();
    };
    card.append(
      el("p", { text: pick(q.a) }),
      el("div", { class: "bar" }, el("button", { class: "primary", type: "button", text: t("Je savais", "I knew it"), onclick: () => rate(true) }), el("button", { class: "secondary", type: "button", text: t("À revoir", "Review again"), onclick: () => rate(false) })),
    );
  }
  wrap.append(card);
  return wrap;
}
