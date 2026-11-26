const WORDS = {
  fr: {
    title: "Scène à trois",
    buyer: "Acheteur",
    store: "Boutique",
    moderator: "Modérateur",
    play: "Jouer",
    saveCast: "Enregistrer la distribution",
    castName: "Nom de cette distribution ?",
    casts: "Distributions…",
    autoFollow: "Suivre l'action",
    phoneAuto: "Téléphone : automatique",
    phoneReal: "Mon téléphone (USB)",
    phoneEmu: "Émulateur",
    phoneWeb: "Aperçu web (pas le vrai téléphone)",
    hideBar: "Masquer la barre (H)",
    phoneHint: "La fenêtre du téléphone se place ici.",
    phonePlace: "Placer le téléphone ici",
    phoneOpen: "Ouvrir l'app (Expo Go)",
    phoneHide: "Fermer la fenêtre",
    ribbonEmpty: "Ce qui passe entre les trois s'affiche ici.",
    noPhone: "Aucun téléphone : branchez le téléphone en USB ou démarrez l'émulateur dans le panneau.",
    expoMissing: "Expo Go n'est pas installé sur ce téléphone.",
    signInPhone: (label) => `Sur le téléphone : Démo › ${label}`,
    webPreview: "Aperçu web du site, pas l'application téléphone.",
    playing: "Connexion des trois acteurs…",
    saved: "Distribution enregistrée.",
    failed: "Échec.",
  },
  en: {
    title: "Three-actor stage",
    buyer: "Buyer",
    store: "Store",
    moderator: "Moderator",
    play: "Play",
    saveCast: "Save the cast",
    castName: "Name of this cast?",
    casts: "Casts…",
    autoFollow: "Follow the action",
    phoneAuto: "Phone: automatic",
    phoneReal: "My phone (USB)",
    phoneEmu: "Emulator",
    phoneWeb: "Web preview (not the real phone)",
    hideBar: "Hide the bar (H)",
    phoneHint: "The phone window goes here.",
    phonePlace: "Place the phone here",
    phoneOpen: "Open the app (Expo Go)",
    phoneHide: "Close the window",
    ribbonEmpty: "What passes between the three shows here.",
    noPhone: "No phone: plug the phone in by USB or start the emulator in the panel.",
    expoMissing: "Expo Go is not installed on this phone.",
    signInPhone: (label) => `On the phone: Démo › ${label}`,
    webPreview: "Web preview of the website, not the phone app.",
    playing: "Signing the three actors in…",
    saved: "Cast saved.",
    failed: "Failed.",
  },
};

const ROLES = ["buyer", "store", "moderator"];
const VIRTUAL = { store: 1366, moderator: 1366, buyer: 400 };
const store = {
  get(k, d) {
    try {
      return localStorage.getItem(k) ?? d;
    } catch {
      return d;
    }
  },
  set(k, v) {
    try {
      localStorage.setItem(k, v);
    } catch {
      return;
    }
  },
};

let lang = store.get("panel.lang", "fr") === "en" ? "en" : "fr";
let state = null;
let since = Date.now() / 1000 - 5;
const events = [];
let followTimer = null;
const $ = (id) => document.getElementById(id);
const w = () => WORDS[lang];
const pick = (o) => (o && typeof o === "object" ? (o[lang] ?? o.fr) : (o ?? ""));
function report(msg) {
  try {
    fetch("/api/stage/client-error", { method: "POST", headers: { "Content-Type": "application/json", "X-Panel": "1" }, body: JSON.stringify({ msg: String(msg).slice(0, 500) }) });
  } catch {
    return;
  }
}
window.addEventListener("error", (e) => report(`${e.message} @${e.lineno}`));
window.addEventListener("unhandledrejection", (e) => report(`rejection: ${e.reason}`));
const channel = "BroadcastChannel" in window ? new BroadcastChannel("tl-stage") : null;

async function api(path, body) {
  const opts = body === undefined ? {} : { method: "POST", headers: { "Content-Type": "application/json", "X-Panel": "1" }, body: JSON.stringify(body) };
  const res = await fetch(path, opts);
  return res.json();
}

function toast(text, bad = false) {
  const t = $("toast");
  t.textContent = text;
  t.className = bad ? "toast bad" : "toast";
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (t.hidden = true), 7000);
}

function applyWords() {
  document.documentElement.lang = lang;
  document.documentElement.dataset.theme = store.get("panel.theme", "dark") === "light" ? "light" : "dark";
  for (const n of document.querySelectorAll("[data-i18n]")) {
    const v = w()[n.dataset.i18n];
    if (typeof v === "string") n.textContent = v;
  }
}

function setFocus(n, from = "local") {
  $("stage").dataset.focus = String(n);
  requestAnimationFrame(fitAll);
  setTimeout(fitAll, 320);
  if (from === "local" && channel) channel.postMessage({ type: "focus", n });
}

function fit(role) {
  const vp = $(`vp-${role}`);
  const frame = $(`frame-${role}`);
  if (!vp || vp.hidden) return;
  const width = VIRTUAL[role];
  const scale = vp.clientWidth / width;
  frame.style.width = `${width}px`;
  frame.style.height = `${vp.clientHeight / scale}px`;
  frame.style.transform = `scale(${scale})`;
}

function fitAll() {
  for (const r of ROLES) fit(r);
}

function personaLabel(key) {
  return (state.personas.find((p) => p.key === key) || {}).label || key;
}

function fillCast() {
  const groups = { buyer: ["buyer"], store: ["store"], moderator: ["moderator"] };
  for (const role of ROLES) {
    const sel = $(`cast-${role}`);
    sel.replaceChildren();
    const fits = state.personas.filter((p) => groups[role].includes(p.kind));
    const rest = state.personas.filter((p) => !groups[role].includes(p.kind));
    for (const p of [...fits, ...rest]) {
      const o = document.createElement("option");
      o.value = p.key;
      o.textContent = p.label;
      sel.append(o);
    }
    sel.value = state.cast[role];
    $(`who-${role}`).textContent = `· ${personaLabel(state.cast[role])}`;
  }
  const casts = $("casts");
  casts.replaceChildren();
  const first = document.createElement("option");
  first.value = "";
  first.textContent = w().casts;
  casts.append(first);
  for (const name of Object.keys(state.casts || {})) {
    const o = document.createElement("option");
    o.value = name;
    o.textContent = name;
    casts.append(o);
  }
  $("auto-follow").checked = !!state.auto_follow;
  $("phone-source").value = state.phone || "auto";
}

function phoneMode() {
  const web = (state.phone || "auto") === "web";
  $("vp-buyer").hidden = !web;
  $("phone-empty").hidden = web;
  if (web) $("phone-tip").textContent = "";
  requestAnimationFrame(fitAll);
}

async function load() {
  state = await api("/api/stage");
  fillCast();
  phoneMode();
}

async function saveCast(name) {
  const cast = Object.fromEntries(ROLES.map((r) => [r, $(`cast-${r}`).value]));
  const res = await api("/api/stage/cast", { cast, name });
  await load();
  return res;
}

function resume() {
  if (store.get("stage.played", "") !== "1") return;
  for (const role of ["store", "moderator"]) if (!$(`frame-${role}`).src) $(`frame-${role}`).src = state.urls[role].first;
  if ((state.phone || "auto") === "web" && !$("frame-buyer").src) $("frame-buyer").src = state.urls.buyer.first;
}

async function play() {
  toast(w().playing);
  store.set("stage.played", "1");
  await saveCast();
  for (const role of ["store", "moderator"]) $(`frame-${role}`).src = state.urls[role].login;
  if ((state.phone || "auto") === "web") {
    $("frame-buyer").src = state.urls.buyer.login;
    $("phone-tip").textContent = w().webPreview;
    return;
  }
  const res = await api("/api/stage/phone/open", {});
  if (res.ok) $("phone-tip").textContent = w().signInPhone(personaLabel(state.cast.buyer));
  else $("phone-tip").textContent = res.error === "expo_go_missing" ? w().expoMissing : w().noPhone;
}

function phoneRect() {
  const r = $("phone-slot").getBoundingClientRect();
  const chromeTop = window.outerHeight - window.innerHeight;
  const chromeLeft = (window.outerWidth - window.innerWidth) / 2;
  const k = window.devicePixelRatio || 1;
  return {
    x: Math.round((window.screenX + chromeLeft + r.left) * k),
    y: Math.round((window.screenY + chromeTop + r.top) * k),
    w: Math.round(r.width * k),
    h: Math.round(r.height * k),
  };
}

async function placePhone() {
  if ((state.phone || "auto") === "web") return;
  const res = await api("/api/stage/phone/show", { rect: phoneRect() });
  if (!res.ok) $("phone-tip").textContent = w().noPhone;
}

let placeTimer = null;
const STAGE_WINDOW = new URLSearchParams(location.search).has("place");
function placeSoon() {
  if (!STAGE_WINDOW) return;
  if (!state || (state.phone || "auto") === "web" || !state.serial) return;
  clearTimeout(placeTimer);
  placeTimer = setTimeout(placePhone, 900);
}

function time(ts) {
  const d = new Date(ts * 1000);
  return d.toTimeString().slice(0, 8);
}

function renderRibbon(fresh) {
  const box = $("ribbon");
  if (!events.length) return;
  box.replaceChildren(
    ...events.slice(0, 30).map((e) => {
      const node = document.createElement("span");
      node.className = fresh.has(e) ? "ev new" : "ev";
      node.dataset.role = e.role;
      const t = document.createElement("time");
      t.textContent = time(e.at);
      const d = document.createElement("span");
      d.className = "d";
      const txt = document.createElement("span");
      txt.textContent = pick(e.text);
      node.append(t, d, txt);
      return node;
    }),
  );
}

async function pollEvents() {
  try {
    const list = await api(`/api/stage/events?since=${since}`);
    if (!list.length) return;
    since = Math.max(since, ...list.map((e) => e.at));
    const fresh = new Set();
    for (const e of list) {
      events.unshift(e);
      fresh.add(e);
    }
    events.length = Math.min(events.length, 60);
    renderRibbon(fresh);
    const target = list.filter((e) => e.to).pop();
    if (target && $("auto-follow").checked) {
      clearTimeout(followTimer);
      followTimer = setTimeout(() => setFocus(ROLES.indexOf(target.to) + 1), 600);
    }
    if (channel) channel.postMessage({ type: "events", list });
  } catch {
    return;
  }
}

let remoteSeq = null;
async function pollRemote() {
  try {
    const res = await api(`/api/stage/remote?after=${remoteSeq ?? 0}`);
    if (remoteSeq === null) {
      remoteSeq = res.seq;
      return;
    }
    for (const item of res.items) {
      remoteSeq = Math.max(remoteSeq, item.seq);
      if (item.type === "focus") setFocus(item.n, "remote");
      if (item.type === "play") play();
      if (item.type === "place" && STAGE_WINDOW) placePhone();
      if (item.type === "bar") {
        document.body.classList.toggle("bar-hidden", !!item.hidden);
        requestAnimationFrame(fitAll);
        placeSoon();
      }
    }
  } catch {
    return;
  }
}

function wire() {
  for (const b of document.querySelectorAll("[data-focus]")) {
    if (b.tagName === "BUTTON") b.addEventListener("click", () => setFocus(Number(b.dataset.focus)));
  }
  document.addEventListener("keydown", (e) => {
    if (e.target.closest("select, input")) return;
    if (["0", "1", "2", "3"].includes(e.key)) setFocus(Number(e.key));
    if (e.key === "h" || e.key === "H") {
      document.body.classList.toggle("bar-hidden");
      requestAnimationFrame(fitAll);
    }
  });
  $("play").addEventListener("click", play);
  $("save-cast").addEventListener("click", async () => {
    const name = prompt(w().castName);
    if (name) {
      await saveCast(name);
      toast(w().saved);
    }
  });
  $("casts").addEventListener("change", async (e) => {
    if (!e.target.value) return;
    await api("/api/stage/load-cast", { name: e.target.value });
    await load();
  });
  for (const r of ROLES) $(`cast-${r}`).addEventListener("change", () => ($(`who-${r}`).textContent = `· ${personaLabel($(`cast-${r}`).value)}`));
  $("auto-follow").addEventListener("change", (e) => api("/api/stage/settings", { auto_follow: e.target.checked }));
  $("phone-source").addEventListener("change", async (e) => {
    await api("/api/stage/settings", { phone: e.target.value });
    state.phone = e.target.value;
    phoneMode();
    resume();
  });
  $("phone-place").addEventListener("click", placePhone);
  $("phone-open").addEventListener("click", async () => {
    const res = await api("/api/stage/phone/open", {});
    if (!res.ok) $("phone-tip").textContent = res.error === "expo_go_missing" ? w().expoMissing : w().noPhone;
  });
  $("phone-hide").addEventListener("click", () => api("/api/stage/phone/hide", {}));
  $("hide-bar").addEventListener("click", () => {
    document.body.classList.add("bar-hidden");
    requestAnimationFrame(fitAll);
    placeSoon();
  });
  new ResizeObserver(fitAll).observe($("stage"));
  window.addEventListener("resize", placeSoon);
  if (channel)
    channel.addEventListener("message", (m) => {
      if (m.data?.type === "focus") setFocus(m.data.n, "remote");
      if (m.data?.type === "play") play();
      if (m.data?.type === "bar") document.body.classList.toggle("bar-hidden", !!m.data.hidden);
    });
}

applyWords();
wire();
await load();
resume();
fitAll();
if (new URLSearchParams(location.search).has("place")) placeSoon();
setInterval(pollEvents, 2000);
setInterval(pollRemote, 700);
