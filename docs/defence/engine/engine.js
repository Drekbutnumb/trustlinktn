(() => {
  const W = 1920;
  const H = 1080;
  const doc = document;
  const root = doc.documentElement;
  const params = new URLSearchParams(location.search);
  const MODE = params.has("export") ? "export" : params.has("presenter") ? "presenter" : "deck";
  const CHECK = params.has("check");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const engineSrc = (doc.currentScript && doc.currentScript.src) || "engine.js";
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const pad = (n) => String(n).padStart(2, "0");
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const mmss = (sec) => `${pad(Math.floor(sec / 60))}:${pad(Math.floor(sec % 60))}`;
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { return; } },
  };

  const STRINGS = {
    en: {
      prev: "Previous slide", next: "Next slide", overview: "Overview", fullscreen: "Full screen", exitFullscreen: "Exit full screen",
      theme: "Theme", presenter: "Presenter window", help: "Keys", buildsAuto: "Builds: auto", buildsStep: "Builds: step by step",
      notes: "Notes", black: "Black screen", controls: "Deck controls", slideOf: (n, t) => `Slide ${n} of ${t}`, goTo: "Go",
      ovTitle: "Overview", ovKeys: "Click a slide · arrows and Enter · Esc to close", noNotes: "No notes for this slide.",
      now: "Now", nextLabel: "Next", elapsed: "Elapsed", thisSlide: "This slide", clock: "Clock", linked: "Linked", notLinked: "Not linked",
      start: "Start timer", pause: "Pause timer", resume: "Resume timer", reset: "Reset", comingUp: "Coming up", nothingAfter: "Nothing after this slide",
      planned: "planned from here", endOfDeck: "End of the deck", first: "First slide", budget: "budget", issues: "issues",
      keys: [
        ["Space → ↓ PgDn Enter", "Next slide (next build in step mode)"],
        ["← ↑ PgUp Backspace", "Previous slide"],
        ["Home End", "First or last slide"],
        ["12 Enter", "Go to slide 12"],
        ["G or Esc", "Overview of all slides"],
        ["F", "Full screen (Esc leaves it)"],
        ["P", "Presenter window with notes and timer"],
        ["N", "Notes on this screen"],
        ["B or .", "Black screen"],
        ["T", "Next theme"],
        ["S", "Builds: automatic or step by step"],
        ["H or ?", "This help"],
      ],
    },
    fr: {
      prev: "Diapositive précédente", next: "Diapositive suivante", overview: "Vue d'ensemble", fullscreen: "Plein écran", exitFullscreen: "Quitter le plein écran",
      theme: "Thème", presenter: "Fenêtre présentateur", help: "Touches", buildsAuto: "Apparitions : auto", buildsStep: "Apparitions : pas à pas",
      notes: "Notes", black: "Écran noir", controls: "Commandes", slideOf: (n, t) => `Diapositive ${n} sur ${t}`, goTo: "Aller",
      ovTitle: "Vue d'ensemble", ovKeys: "Clic sur une diapositive · flèches et Entrée · Échap pour fermer", noNotes: "Pas de notes pour cette diapositive.",
      now: "Maintenant", nextLabel: "Suivante", elapsed: "Écoulé", thisSlide: "Cette diapositive", clock: "Heure", linked: "Liée", notLinked: "Non liée",
      start: "Lancer le chrono", pause: "Pause", resume: "Reprendre", reset: "Remettre à zéro", comingUp: "À venir", nothingAfter: "Rien après cette diapositive",
      planned: "prévues à partir d'ici", endOfDeck: "Fin de la présentation", first: "Première diapositive", budget: "prévu", issues: "problèmes",
      keys: [
        ["Espace → ↓ PgDn Entrée", "Diapositive suivante (apparition suivante en mode pas à pas)"],
        ["← ↑ PgUp Retour", "Diapositive précédente"],
        ["Home End", "Première ou dernière diapositive"],
        ["12 Entrée", "Aller à la diapositive 12"],
        ["G ou Échap", "Vue d'ensemble"],
        ["F", "Plein écran (Échap pour quitter)"],
        ["P", "Fenêtre présentateur : notes et chrono"],
        ["N", "Notes sur cet écran"],
        ["B ou .", "Écran noir"],
        ["T", "Thème suivant"],
        ["S", "Apparitions automatiques ou pas à pas"],
        ["H ou ?", "Cette aide"],
      ],
    },
  };

  const ICONS = {
    prev: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
    overview: '<svg viewBox="0 0 24 24"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></svg>',
    fullscreen: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/></svg>',
    exitFullscreen: '<svg viewBox="0 0 24 24"><path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/></svg>',
    theme: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" stroke="none"/></svg>',
    presenter: '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>',
    help: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.7M12 17h.01"/></svg>',
    steps: '<svg viewBox="0 0 24 24"><path d="M4 18h5v-5H4zM9.5 13h5V8h-5zM15 8h5V3h-5z"/></svg>',
  };

  const config = {
    title: "", lang: "", strings: null, themes: ["dark"], theme: null, key: null, author: "", footer: "",
    buildBase: 240, buildStagger: 190, buildDuration: 650, talkMinutes: 0, parts: null,
  };
  let configured = false;
  const defs = [];
  const listeners = new Map();
  const emit = (ev, data) => { (listeners.get(ev) || []).forEach((fn) => { try { fn(data); } catch (e) { console.error(e); } }); };

  let S = STRINGS.en;
  let themes = [];
  let slides = [];
  let parts = [];
  let viewport = null;
  let stage = null;
  let bar = null;
  let progress = null;
  let overview = null;
  let help = null;
  let notes = null;
  let live = null;
  let black = null;
  let cur = -1;
  let step = 0;
  let stepMode = false;
  let isBlack = false;
  let digits = "";
  let digitTimer = 0;
  let settleResolve = null;
  let settlePromise = Promise.resolve();
  let settleTimer = 0;
  let ovBuilt = false;
  let ovSel = 0;
  let hideTimer = 0;
  let presenterWin = null;
  let audit = null;

  function themeList() {
    return (config.themes && config.themes.length ? config.themes : ["dark"]).map((t) => (typeof t === "string" ? { name: t } : { ...t })).map((t) => ({
      name: t.name,
      label: t.label || t.name,
      dark: typeof t.dark === "boolean" ? t.dark : /dark|night|black/i.test(t.name),
    }));
  }

  function themeKey() {
    return `deck-theme:${config.key || location.pathname}`;
  }

  function applyTheme(name, remember) {
    const t = themes.find((x) => x.name === name) || themes[0];
    root.dataset.theme = t.name;
    root.dataset.scheme = t.dark ? "dark" : "light";
    doc.querySelectorAll("img[data-dark]").forEach((img) => {
      if (!img.dataset.light) img.dataset.light = img.getAttribute("src") || "";
      const want = t.dark ? img.dataset.dark : img.dataset.light;
      if (want && img.getAttribute("src") !== want) img.setAttribute("src", want);
    });
    if (remember) store.set(themeKey(), t.name);
    if (bar) paintChrome();
    emit("theme", t.name);
  }

  function setTheme(name, silent) {
    if (!themes.some((x) => x.name === name)) return;
    if (root.dataset.theme === name) return;
    applyTheme(name, true);
    if (!silent) broadcast();
  }

  function cycleTheme() {
    if (themes.length < 2) return;
    const i = themes.findIndex((x) => x.name === root.dataset.theme);
    setTheme(themes[(i + 1) % themes.length].name);
  }

  function initialTheme() {
    const fromUrl = params.get("theme");
    if (fromUrl && themes.some((x) => x.name === fromUrl)) return fromUrl;
    const saved = store.get(themeKey());
    if (saved && themes.some((x) => x.name === saved)) return saved;
    if (config.theme && themes.some((x) => x.name === config.theme)) return config.theme;
    return themes[0].name;
  }

  function maxBuild(el) {
    let m = 0;
    el.querySelectorAll("[data-build]").forEach((b) => { m = Math.max(m, +b.dataset.build || 1); });
    return m;
  }

  function applyBuilds(el, upTo, animate) {
    const items = [...el.querySelectorAll("[data-build]")];
    let kmin = Infinity;
    items.forEach((b) => {
      const k = +b.dataset.build || 1;
      if (k <= upTo && !b.classList.contains("on")) kmin = Math.min(kmin, k);
    });
    let maxEnd = 0;
    const base = animate === "enter" ? config.buildBase : 0;
    items.forEach((b) => {
      const k = +b.dataset.build || 1;
      const on = k <= upTo;
      if (!on) { b.classList.remove("on"); b.style.transitionDelay = ""; return; }
      if (b.classList.contains("on")) return;
      if (!animate || reduce.matches) { b.style.transitionDelay = ""; b.classList.add("on"); return; }
      const d = b.dataset.buildDelay !== undefined ? +b.dataset.buildDelay : base + (k - kmin) * config.buildStagger;
      b.style.transitionDelay = `${d}ms`;
      maxEnd = Math.max(maxEnd, d + config.buildDuration * 1.3);
      b.classList.add("on");
    });
    return maxEnd;
  }

  function settleAfter(ms) {
    clearTimeout(settleTimer);
    settlePromise = new Promise((res) => { settleResolve = res; });
    settleTimer = setTimeout(() => settleResolve(), ms);
  }

  function slideImages(el) {
    return [...el.querySelectorAll("img")].map((im) => (im.complete ? Promise.resolve() : new Promise((r) => { im.addEventListener("load", r, { once: true }); im.addEventListener("error", r, { once: true }); })));
  }

  function settled() {
    const fonts = doc.fonts && doc.fonts.ready ? doc.fonts.ready : Promise.resolve();
    const el = slides[cur] || stage;
    return Promise.all([settlePromise, fonts, ...slideImages(el)]).then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  }

  function pauseMedia(el) {
    if (!el) return;
    el.querySelectorAll("video,audio").forEach((v) => { if (!v.paused) v.pause(); });
  }

  function show(i, opts = {}) {
    if (!slides.length) return;
    i = clamp(i, 0, slides.length - 1);
    const changed = i !== cur;
    const prevEl = cur >= 0 ? slides[cur] : null;
    const el = slides[i];
    const max = maxBuild(el);
    const dir = opts.dir || (i > cur ? "fwd" : "back");
    let target;
    if (opts.step !== undefined) target = clamp(opts.step, 0, max);
    else if (stepMode) target = dir === "back" && changed ? max : 0;
    else target = max;
    const wasStep = step;
    cur = i;
    step = target;
    if (changed) {
      pauseMedia(prevEl);
      slides.forEach((s, k) => {
        s.classList.toggle("is-current", k === cur);
        s.setAttribute("aria-hidden", k === cur ? "false" : "true");
      });
      el.classList.add("instant");
      el.querySelectorAll("[data-build]").forEach((b) => { b.classList.remove("on"); b.style.transitionDelay = ""; });
      void el.offsetWidth;
      el.classList.remove("instant");
      const animate = dir === "back" || opts.instant ? null : "enter";
      let end = 0;
      if (animate) end = applyBuilds(el, step, "enter");
      else { el.classList.add("instant"); applyBuilds(el, step, null); void el.offsetWidth; el.classList.remove("instant"); }
      settleAfter(Math.max(end, reduce.matches ? 60 : 400) + 80);
    } else {
      if (step < wasStep) {
        el.classList.add("instant");
        applyBuilds(el, step, null);
        void el.offsetWidth;
        el.classList.remove("instant");
        settleAfter(60);
      } else {
        const end = applyBuilds(el, step, opts.instant || step === wasStep ? null : "step");
        settleAfter(end + 80);
      }
    }
    paintChrome();
    const hash = `#${cur + 1}`;
    if (location.hash !== hash) history.replaceState(null, "", hash);
    if (live && changed) live.textContent = S.slideOf(cur + 1, slides.length) + ": " + defs[cur].title;
    emit("slide", { index: cur, step, slide: defs[cur], el });
    if (!opts.silent) broadcast();
    if (CHECK && audit) settled().then(() => runCheck());
  }

  function next() {
    if (isBlack) { setBlack(false); return; }
    if (stepMode && step < maxBuild(slides[cur])) { show(cur, { step: step + 1, dir: "fwd" }); return; }
    if (cur < slides.length - 1) show(cur + 1, { dir: "fwd" });
  }

  function prev() {
    if (isBlack) { setBlack(false); return; }
    if (stepMode && step > 0) { show(cur, { step: step - 1, dir: "back" }); return; }
    if (cur > 0) show(cur - 1, { dir: "back" });
  }

  function go(i, opts) {
    show(i, { dir: i >= cur ? "fwd" : "back", ...(opts || {}) });
  }

  function fromHash() {
    const m = /^#(\d+)/.exec(location.hash);
    return m ? clamp(+m[1] - 1, 0, Math.max(0, slides.length - 1)) : 0;
  }

  const ID = Math.random().toString(36).slice(2);
  const peers = new Set();
  let channel = null;
  function busKey() { return `deck:${config.key || location.pathname}`; }

  function send(msg) {
    const m = { ...msg, from: ID, mode: MODE };
    if (channel) { try { channel.postMessage(m); } catch { channel = null; } }
    peers.forEach((w) => { try { if (w.closed) peers.delete(w); else w.postMessage({ deckBus: m }, "*"); } catch { peers.delete(w); } });
    if (window.opener) { try { if (!window.opener.closed) window.opener.postMessage({ deckBus: m }, "*"); } catch { return; } }
  }

  let lastPeer = 0;
  function onBus(fn) {
    try { channel = new BroadcastChannel(busKey()); } catch { channel = null; }
    if (channel) channel.addEventListener("message", (e) => { if (e.data && e.data.from !== ID) { lastPeer = Date.now(); fn(e.data); } });
    addEventListener("message", (e) => {
      const m = e.data && e.data.deckBus;
      if (!m || m.from === ID) return;
      if (e.source && e.source !== window) peers.add(e.source);
      lastPeer = Date.now();
      fn(m);
    });
  }

  function state() {
    return { index: cur, step, theme: root.dataset.theme, black: isBlack, stepMode };
  }

  function broadcast() {
    if (cur < 0 || MODE === "export") return;
    send({ type: "state", ...state() });
  }

  function applyRemote(m) {
    if (m.theme && m.theme !== root.dataset.theme && themes.some((x) => x.name === m.theme)) applyTheme(m.theme, true);
    if (typeof m.stepMode === "boolean" && m.stepMode !== stepMode) { stepMode = m.stepMode; paintChrome(); }
    if (typeof m.black === "boolean" && m.black !== isBlack) setBlack(m.black, true);
    if (typeof m.index === "number" && (m.index !== cur || m.step !== step)) show(m.index, { step: m.step, silent: true, dir: m.index >= cur ? "fwd" : "back" });
    if (MODE === "presenter") pvRender();
  }

  function setBlack(on, silent) {
    isBlack = !!on;
    if (black) black.classList.toggle("on", isBlack);
    if (MODE === "presenter") pvRender();
    if (!silent) broadcast();
  }

  function setStepMode(on) {
    stepMode = !!on;
    paintChrome();
    broadcast();
  }

  function fullscreen() {
    try {
      const p = doc.fullscreenElement ? doc.exitFullscreen() : root.requestFullscreen();
      if (p && p.catch) p.catch(() => {});
    } catch { return; }
  }

  function fit() {
    if (!stage || MODE === "export") return;
    const box = viewport.getBoundingClientRect();
    const s = Math.min(box.width / W, box.height / H) || 1;
    stage.style.transform = `translate(${((box.width - W * s) / 2).toFixed(2)}px, ${((box.height - H * s) / 2).toFixed(2)}px) scale(${s.toFixed(5)})`;
    root.style.setProperty("--deck-scale", s.toFixed(5));
    if (overview && !overview.hidden) ovScale();
    doc.querySelectorAll(".pv-frame .ov-stage").forEach((st) => { st.style.transform = `scale(${(st.parentElement.clientWidth / W).toFixed(5)})`; });
  }

  function barButton(act, icon, label, wide) {
    return `<button type="button" data-act="${act}" class="${wide ? "wide" : ""}" aria-label="${esc(label)}" title="${esc(label)}">${ICONS[icon] || ""}<span class="lbl">${esc(label)}</span></button>`;
  }

  function buildChrome(host) {
    progress = doc.createElement("div");
    progress.className = "deck-progress";
    progress.setAttribute("aria-hidden", "true");
    progress.innerHTML = parts.map((p) => `<i class="seg" style="--n:${p.slides.length}" title="${esc(p.name)}"><b></b></i>`).join("");
    bar = doc.createElement("div");
    bar.className = "deck-bar";
    bar.setAttribute("role", "toolbar");
    bar.setAttribute("aria-label", S.controls);
    bar.innerHTML = [
      barButton("prev", "prev", S.prev),
      `<span class="deck-counter" aria-live="off"><span class="n">1</span><span class="t">/ ${slides.length}</span></span>`,
      barButton("next", "next", S.next),
      `<span class="deck-part"></span>`,
      barButton("overview", "overview", S.overview),
      barButton("fullscreen", "fullscreen", S.fullscreen, true),
      themes.length > 1 ? barButton("theme", "theme", S.theme, true) : "",
      barButton("presenter", "presenter", S.presenter),
      barButton("steps", "steps", S.buildsAuto),
      barButton("help", "help", S.help),
      `<span class="deck-flag"></span>`,
    ].join("");
    black = doc.createElement("div");
    black.className = "deck-black";
    black.setAttribute("aria-hidden", "true");
    overview = doc.createElement("div");
    overview.className = "deck-overview";
    overview.hidden = true;
    overview.setAttribute("role", "dialog");
    overview.setAttribute("aria-label", S.ovTitle);
    overview.innerHTML = `<div class="ov-head"><span>${esc(S.ovTitle)}</span><span class="keys">${esc(S.ovKeys)}</span></div><div class="ov-body"></div>`;
    help = doc.createElement("div");
    help.className = "deck-help";
    help.hidden = true;
    help.setAttribute("role", "dialog");
    help.setAttribute("aria-label", S.help);
    help.innerHTML = `<div class="card flat"><h3>${esc(S.help)}</h3><dl>${S.keys.map(([k, d]) => `<div><dt>${esc(k)}</dt><dd>${esc(d)}</dd></div>`).join("")}</dl></div>`;
    notes = doc.createElement("div");
    notes.className = "deck-notes";
    notes.hidden = true;
    live = doc.createElement("div");
    live.className = "deck-live";
    live.setAttribute("aria-live", "polite");
    live.setAttribute("aria-atomic", "true");
    host.append(black, progress, bar, overview, help, notes, live);
  }

  function paintChrome() {
    if (!bar || cur < 0) return;
    const d = defs[cur];
    bar.querySelector(".deck-counter .n").textContent = digits ? "" : String(cur + 1);
    bar.querySelector(".deck-counter .t").textContent = digits ? "" : `/ ${slides.length}`;
    let g = bar.querySelector(".deck-counter .goto");
    if (digits) {
      if (!g) { g = doc.createElement("span"); g.className = "goto"; bar.querySelector(".deck-counter").appendChild(g); }
      g.textContent = `${S.goTo} ${digits}`;
    } else if (g) g.remove();
    bar.querySelector(".deck-part").textContent = d.part || "";
    const fs = bar.querySelector('[data-act="fullscreen"]');
    const inFs = !!doc.fullscreenElement;
    fs.innerHTML = `${ICONS[inFs ? "exitFullscreen" : "fullscreen"]}<span class="lbl">${esc(inFs ? S.exitFullscreen : S.fullscreen)}</span>`;
    fs.setAttribute("aria-label", inFs ? S.exitFullscreen : S.fullscreen);
    fs.title = inFs ? S.exitFullscreen : S.fullscreen;
    fs.setAttribute("aria-pressed", inFs ? "true" : "false");
    const th = bar.querySelector('[data-act="theme"]');
    if (th) {
      const t = themes.find((x) => x.name === root.dataset.theme) || themes[0];
      th.querySelector(".lbl").textContent = `${S.theme}: ${t.label}`;
      th.setAttribute("aria-label", `${S.theme}: ${t.label}`);
      th.title = `${S.theme}: ${t.label}`;
    }
    const st = bar.querySelector('[data-act="steps"]');
    st.setAttribute("aria-pressed", stepMode ? "true" : "false");
    st.setAttribute("aria-label", stepMode ? S.buildsStep : S.buildsAuto);
    st.title = stepMode ? S.buildsStep : S.buildsAuto;
    st.querySelector(".lbl").textContent = stepMode ? S.buildsStep : S.buildsAuto;
    st.classList.toggle("wide", stepMode);
    progress.querySelectorAll(".seg").forEach((seg, k) => {
      const p = parts[k];
      const first = p.slides[0];
      const last = p.slides[p.slides.length - 1];
      const v = cur > last ? 1 : cur < first ? 0 : (cur - first + 1) / p.slides.length;
      seg.querySelector("b").style.setProperty("--p", v.toFixed(4));
    });
    if (!notes.hidden) paintNotes();
    if (!overview.hidden) ovMark();
  }

  function notesHtml(text) {
    return esc(text).replace(/\[([^\]]+)\]/g, '<span class="ph">[$1]</span>').replace(/\n\s*\n/g, "<br><br>");
  }

  function paintNotes() {
    const d = defs[cur];
    notes.innerHTML = `<span class="k">${cur + 1} / ${slides.length} · ${esc(d.title)}${d.time ? ` · ${d.time} s` : ""}</span>${d.notes ? notesHtml(d.notes) : `<span class="muted">${esc(S.noNotes)}</span>`}`;
  }

  function toggleNotes() {
    notes.hidden = !notes.hidden;
    if (!notes.hidden) paintNotes();
  }

  function showBar() {
    if (!bar) return;
    bar.dataset.hidden = "0";
    root.dataset.idle = "0";
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => { if (!bar.contains(doc.activeElement)) { bar.dataset.hidden = "1"; root.dataset.idle = "1"; } }, 2500);
  }

  function cloneSlide(i) {
    const c = slides[i].cloneNode(true);
    c.removeAttribute("id");
    c.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id"));
    c.querySelectorAll("video,audio,iframe").forEach((x) => x.remove());
    c.querySelectorAll("a,button,input,select,textarea").forEach((x) => { x.setAttribute("tabindex", "-1"); x.removeAttribute("href"); });
    c.querySelectorAll("[data-build]").forEach((b) => { b.classList.add("on"); b.style.transitionDelay = ""; });
    c.classList.add("is-current", "instant");
    c.setAttribute("aria-hidden", "true");
    c.setAttribute("inert", "");
    return c;
  }

  function buildOverview() {
    const body = overview.querySelector(".ov-body");
    body.innerHTML = "";
    const flat = parts.length > 1 && slides.length / parts.length < 2;
    const groups = flat ? [{ name: "", slides: slides.map((s, i) => i) }] : parts;
    groups.forEach((p) => {
      const sec = doc.createElement("section");
      sec.innerHTML = `<h4>${esc(p.name || "")}</h4><div class="ov-grid"></div>`;
      if (!p.name) sec.querySelector("h4").remove();
      const grid = sec.querySelector(".ov-grid");
      p.slides.forEach((i) => {
        const b = doc.createElement("button");
        b.type = "button";
        b.className = "ov-item";
        b.dataset.i = i;
        b.setAttribute("aria-label", `${i + 1}. ${defs[i].title}`);
        b.innerHTML = `<div class="ov-frame"><div class="ov-stage"></div></div><div class="ov-cap"><span class="n">${pad(i + 1)}</span><span>${esc(defs[i].title)}</span></div>`;
        b.querySelector(".ov-stage").appendChild(cloneSlide(i));
        grid.appendChild(b);
      });
      body.appendChild(sec);
    });
    ovBuilt = true;
  }

  function ovScale() {
    overview.querySelectorAll(".ov-frame").forEach((f) => {
      f.querySelector(".ov-stage").style.transform = `scale(${(f.clientWidth / W).toFixed(5)})`;
    });
  }

  function ovMark() {
    overview.querySelectorAll(".ov-item").forEach((b) => {
      const i = +b.dataset.i;
      b.classList.toggle("cur", i === cur);
      b.classList.toggle("sel", i === ovSel);
    });
  }

  function openOverview() {
    if (!ovBuilt) buildOverview();
    overview.hidden = false;
    ovScale();
    ovSel = cur;
    ovMark();
    const el = overview.querySelector(`.ov-item[data-i="${cur}"]`);
    if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: "center" }); }
  }

  function closeOverview() {
    overview.hidden = true;
    if (viewport) viewport.focus({ preventScroll: true });
  }

  function ovKey(e) {
    const k = e.key;
    const items = [...overview.querySelectorAll(".ov-item")];
    if (k === "Escape" || k === "g" || k === "G") { closeOverview(); e.preventDefault(); return; }
    if (k === "Enter" || k === " ") { closeOverview(); go(ovSel); e.preventDefault(); return; }
    let d = 0;
    if (k === "ArrowRight") d = 1;
    else if (k === "ArrowLeft") d = -1;
    else if (k === "ArrowDown" || k === "ArrowUp") {
      const r = items[ovSel].getBoundingClientRect();
      const cands = items.map((el, i) => ({ i, r: el.getBoundingClientRect() })).filter((o) => (k === "ArrowDown" ? o.r.top > r.top + 5 : o.r.top < r.top - 5));
      if (cands.length) {
        const rowTop = k === "ArrowDown" ? Math.min(...cands.map((o) => o.r.top)) : Math.max(...cands.map((o) => o.r.top));
        const row = cands.filter((o) => Math.abs(o.r.top - rowTop) < 5);
        row.sort((a, b) => Math.abs(a.r.left - r.left) - Math.abs(b.r.left - r.left));
        ovSel = row[0].i;
      }
    } else if (k === "Home") ovSel = 0;
    else if (k === "End") ovSel = items.length - 1;
    else return;
    if (d) ovSel = clamp(ovSel + d, 0, items.length - 1);
    ovMark();
    items[ovSel].focus({ preventScroll: true });
    items[ovSel].scrollIntoView({ block: "nearest" });
    e.preventDefault();
  }

  function setDigits(d) {
    digits = d;
    paintChrome();
    clearTimeout(digitTimer);
    if (d) { showBar(); digitTimer = setTimeout(() => setDigits(""), 3000); }
  }

  function openPresenter() {
    const url = `${location.href.split("#")[0].split("?")[0]}?presenter#${cur + 1}`;
    presenterWin = window.open(url, `deck-presenter-${busKey()}`, "popup,width=1440,height=900");
    if (presenterWin) peers.add(presenterWin);
  }

  function inField(t) {
    if (!t || t === doc.body || t === root) return false;
    const tag = t.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "VIDEO" || tag === "AUDIO") return true;
    if (t.isContentEditable) return true;
    return false;
  }

  function onKey(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key;
    const t = e.target;
    if (inField(t)) return;
    const inSlideControl = stage && stage.contains(t) && t.closest("button,a[href],summary,[role=button]");
    if (inSlideControl && (k === " " || k === "Enter")) return;
    if (bar && bar.contains(t) && (k === " " || k === "Enter")) return;
    if (!overview.hidden) { ovKey(e); return; }
    if (!help.hidden) {
      if (k === "Escape" || k === "?" || k === "h" || k === "H") { help.hidden = true; e.preventDefault(); }
      return;
    }
    if (/^[0-9]$/.test(k)) { setDigits((digits + k).slice(-3)); e.preventDefault(); return; }
    if (digits && k === "Enter") {
      const n = +digits;
      setDigits("");
      if (n >= 1 && n <= slides.length) go(n - 1);
      e.preventDefault();
      return;
    }
    if (digits && k === "Backspace") { setDigits(digits.slice(0, -1)); e.preventDefault(); return; }
    if (digits && k === "Escape") { setDigits(""); e.preventDefault(); return; }
    switch (k) {
      case " ": case "ArrowRight": case "ArrowDown": case "PageDown": case "Enter": next(); break;
      case "ArrowLeft": case "ArrowUp": case "PageUp": case "Backspace": prev(); break;
      case "Home": go(0); break;
      case "End": go(slides.length - 1); break;
      case "Escape":
        if (doc.fullscreenElement) { fullscreen(); break; }
        if (MODE === "deck") openOverview();
        break;
      case "g": case "G": if (MODE === "deck") openOverview(); break;
      case "f": case "F": fullscreen(); break;
      case "t": case "T": cycleTheme(); break;
      case "b": case "B": case ".": setBlack(!isBlack); break;
      case "p": case "P": if (MODE === "deck") openPresenter(); break;
      case "n": case "N": if (MODE === "deck") toggleNotes(); break;
      case "s": case "S": setStepMode(!stepMode); break;
      case "h": case "H": case "?": help.hidden = !help.hidden; break;
      default: return;
    }
    if (k !== "Escape" || MODE === "deck") e.preventDefault();
    showBar();
  }

  function act(a, btn) {
    if (btn) btn.blur();
    if (a === "prev") prev();
    else if (a === "next") next();
    else if (a === "overview") openOverview();
    else if (a === "fullscreen") fullscreen();
    else if (a === "theme") cycleTheme();
    else if (a === "presenter") openPresenter();
    else if (a === "steps") setStepMode(!stepMode);
    else if (a === "help") help.hidden = !help.hidden;
    else if (a === "black") setBlack(!isBlack);
    else if (a === "home") go(0);
    else if (a === "notes") toggleNotes();
    if (viewport) viewport.focus({ preventScroll: true });
  }

  function onStageClick(e) {
    if (e.button !== 0) return;
    const goTo = e.target.closest("[data-go]");
    if (goTo) {
      const v = goTo.dataset.go;
      const i = /^\d+$/.test(v) ? +v - 1 : defs.findIndex((d) => d.id === v);
      if (i >= 0) { e.preventDefault(); go(i); }
      return;
    }
    if (e.target.closest("a[href],button,input,select,textarea,video,audio,summary,[data-no-nav]")) return;
    next();
  }

  let touchX = null;
  let touchY = null;
  function onTouchStart(e) {
    const t = e.changedTouches[0];
    touchX = t.clientX;
    touchY = t.clientY;
  }
  function onTouchEnd(e) {
    if (touchX === null) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchX;
    const dy = t.clientY - touchY;
    touchX = null;
    if (Math.abs(dx) < 60 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx < 0) next(); else prev();
  }

  function loadAudit() {
    return new Promise((res) => {
      if (window.DeckAudit) { res(window.DeckAudit); return; }
      const s = doc.createElement("script");
      s.src = engineSrc.replace(/engine\.js(\?.*)?$/, "audit.js");
      s.onload = () => res(window.DeckAudit || null);
      s.onerror = () => res(null);
      doc.head.appendChild(s);
    });
  }

  function runCheck() {
    if (!audit || cur < 0) return;
    doc.querySelectorAll("[data-check-flag]").forEach((el) => el.removeAttribute("data-check-flag"));
    const el = slides[cur];
    const found = audit(el, { safe: 48 });
    found.forEach((p) => { if (p.el) p.el.setAttribute("data-check-flag", p.problem); });
    const flag = bar.querySelector(".deck-flag");
    flag.textContent = found.length ? `${found.length} ${S.issues}` : "";
    flag.classList.toggle("on", found.length > 0);
    if (found.length) {
      console.warn(`[deck check] slide ${cur + 1} (${defs[cur].id}): ${found.length} ${S.issues}`);
      console.table(found.map((p) => ({ selector: p.selector, problem: p.problem, detail: p.detail })));
      showBar();
    }
  }

  function buildStage(host) {
    viewport = doc.createElement("div");
    viewport.className = "deck-viewport";
    viewport.tabIndex = -1;
    stage = doc.createElement("div");
    stage.className = "deck-stage";
    stage.setAttribute("role", "region");
    stage.setAttribute("aria-label", config.title);
    stage.innerHTML = defs.map((d, i) => `<section class="slide${d.className ? " " + esc(d.className) : ""}" id="${esc(d.id)}" data-index="${i}" data-part="${esc(d.part || "")}" aria-roledescription="slide" aria-label="${esc(`${i + 1}. ${d.title}`)}" aria-hidden="true">${d.html}</section>`).join("");
    viewport.appendChild(stage);
    host.appendChild(viewport);
    slides = [...stage.querySelectorAll(":scope > .slide")];
    stage.querySelectorAll("[data-build]").forEach((b) => b.classList.add("build"));
    stage.querySelectorAll("img").forEach((im) => { if (!im.hasAttribute("loading")) im.setAttribute("loading", "eager"); im.setAttribute("decoding", "async"); });
  }

  function computeParts() {
    const order = config.parts ? [...config.parts] : [];
    defs.forEach((d) => { const p = d.part || ""; if (!order.includes(p)) order.push(p); });
    parts = order.map((name) => ({ name, slides: [] }));
    defs.forEach((d, i) => parts.find((p) => p.name === (d.part || "")).slides.push(i));
    parts = parts.filter((p) => p.slides.length);
  }

  function finishConfig() {
    if (configured) return;
    configured = true;
    if (!config.title) config.title = doc.title || "Deck";
    if (!config.lang) config.lang = (root.lang || "en").slice(0, 2).toLowerCase();
    S = { ...(STRINGS[config.lang] || STRINGS.en), ...(config.strings || {}) };
    themes = themeList();
    applyTheme(initialTheme(), false);
  }

  function pvBuild() {
    root.dataset.mode = "presenter";
    doc.title = `${config.title} · ${S.presenter}`;
    const ui = doc.createElement("div");
    ui.className = "pv";
    ui.innerHTML = `
      <header class="pv-top">
        <span class="pv-title">${esc(config.title)}</span>
        <div class="pv-cell"><span class="k">${esc(S.now)}</span><span class="v sm" data-pv="num"></span></div>
        <div class="pv-cell"><span class="k">${esc(S.elapsed)}</span><span class="v" data-pv="elapsed">00:00</span></div>
        <div class="pv-cell" data-pv="budgetCell"><span class="k">${esc(S.thisSlide)}</span><span class="v sm" data-pv="budget"></span><i class="pv-meter"><b data-pv="meter"></b></i></div>
        <div class="pv-cell"><span class="k">${esc(S.clock)}</span><span class="v" data-pv="clock"></span></div>
        <span class="pv-sp"></span>
        <span class="pv-link" data-pv="link">${esc(S.notLinked)}</span>
        <button class="pv-btn" type="button" data-act="timer">${esc(S.start)}</button>
        <button class="pv-btn" type="button" data-act="reset">${esc(S.reset)}</button>
      </header>
      <main class="pv-main">
        <section class="pv-col">
          <div class="pv-label"><span>${esc(S.now)}</span><b data-pv="title"></b></div>
          <div class="pv-frame" data-pv="cur"></div>
          <div class="pv-ctrl">
            <button class="pv-btn big" type="button" data-act="prev">← ${esc(S.prev)}</button>
            <button class="pv-btn big" type="button" data-act="next">${esc(S.next)} →</button>
            <button class="pv-btn" type="button" data-act="black">${esc(S.black)} · B</button>
            ${themes.length > 1 ? `<button class="pv-btn" type="button" data-act="theme">${esc(S.theme)} · T</button>` : ""}
            <button class="pv-btn" type="button" data-act="steps">${esc(S.buildsAuto)} · S</button>
            <button class="pv-btn" type="button" data-act="home">${esc(S.first)}</button>
          </div>
          <ol class="pv-up" data-pv="up"></ol>
        </section>
        <section class="pv-col">
          <div class="pv-label"><span>${esc(S.nextLabel)}</span><b data-pv="ntitle"></b></div>
          <div class="pv-frame" data-pv="next"><div class="ov-stage"></div></div>
          <div class="pv-notes" data-pv="notes"></div>
        </section>
      </main>`;
    doc.body.prepend(ui);
    const curFrame = ui.querySelector('[data-pv="cur"]');
    curFrame.appendChild(viewport);
    ui.addEventListener("click", (e) => {
      const b = e.target.closest("[data-act]");
      if (!b) return;
      b.blur();
      const a = b.dataset.act;
      if (a === "timer") pvToggleTimer();
      else if (a === "reset") pvResetTimer();
      else act(a, b);
    });
    return ui;
  }

  const timer = { start: null, acc: 0 };
  let slideEnteredAt = Date.now();
  let pvUi = null;
  const pv = (k) => pvUi.querySelector(`[data-pv="${k}"]`);
  const elapsed = () => (timer.acc + (timer.start ? Date.now() - timer.start : 0)) / 1000;

  function pvLoadTimer() {
    try {
      const t = JSON.parse(store.get(`deck-timer:${busKey()}`) || "null");
      if (t && typeof t.acc === "number") { timer.acc = t.acc; timer.start = t.start; }
    } catch { return; }
  }
  function pvSaveTimer() { store.set(`deck-timer:${busKey()}`, JSON.stringify(timer)); }
  function pvToggleTimer() {
    if (timer.start) { timer.acc += Date.now() - timer.start; timer.start = null; } else timer.start = Date.now();
    pvSaveTimer();
    pvTick();
  }
  function pvResetTimer() {
    timer.start = null;
    timer.acc = 0;
    slideEnteredAt = Date.now();
    pvSaveTimer();
    pvTick();
  }

  function pvRender() {
    if (!pvUi || cur < 0) return;
    const d = defs[cur];
    pv("num").textContent = `${cur + 1} / ${slides.length}`;
    pv("title").textContent = d.title;
    const ni = cur + 1 < slides.length ? cur + 1 : -1;
    pv("ntitle").textContent = ni < 0 ? S.endOfDeck : `${pad(ni + 1)} · ${defs[ni].title}`;
    const nextStage = pv("next").querySelector(".ov-stage");
    if (nextStage.dataset.i !== String(ni)) {
      nextStage.dataset.i = String(ni);
      nextStage.innerHTML = "";
      if (ni >= 0) nextStage.appendChild(cloneSlide(ni));
    }
    pv("notes").innerHTML = d.notes ? notesHtml(d.notes) : `<span class="empty">${esc(S.noNotes)}</span>`;
    const up = [];
    for (let k = cur + 1; k < defs.length && up.length < 6; k += 1) up.push(k);
    pv("up").innerHTML = up.map((k) => `<li><span class="n">${pad(k + 1)}</span><span>${esc(defs[k].title)}</span><span class="s">${defs[k].time ? `${defs[k].time} s` : ""}</span></li>`).join("") || `<li class="empty">${esc(S.nothingAfter)}</li>`;
    const rest = defs.slice(cur).reduce((a, x) => a + (x.time || 0), 0);
    const lab = pvUi.querySelector(".pv-label span");
    lab.textContent = rest ? `${S.now} · ${mmss(rest)} ${S.planned}` : S.now;
    pvUi.querySelector('[data-act="black"]').classList.toggle("on", isBlack);
    const stb = pvUi.querySelector('[data-act="steps"]');
    stb.textContent = `${stepMode ? S.buildsStep : S.buildsAuto} · S`;
    stb.classList.toggle("on", stepMode);
    const thb = pvUi.querySelector('[data-act="theme"]');
    if (thb) { const t = themes.find((x) => x.name === root.dataset.theme) || themes[0]; thb.textContent = `${S.theme}: ${t.label} · T`; }
    fit();
    pvTick();
  }

  function pvTick() {
    if (!pvUi || cur < 0) return;
    const e = elapsed();
    pv("elapsed").textContent = mmss(e);
    const d = defs[cur];
    const spent = (Date.now() - slideEnteredAt) / 1000;
    const cell = pv("budgetCell");
    if (d.time) {
      pv("budget").textContent = `${mmss(spent)} / ${mmss(d.time)}`;
      pv("meter").style.width = `${Math.min(100, (spent / d.time) * 100).toFixed(1)}%`;
      cell.classList.toggle("over", spent > d.time);
    } else {
      pv("budget").textContent = mmss(spent);
      pv("meter").style.width = "0%";
      cell.classList.remove("over");
    }
    const now = new Date();
    pv("clock").textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    pvUi.querySelector('[data-act="timer"]').textContent = timer.start ? S.pause : timer.acc ? S.resume : S.start;
    const l = pv("link");
    const on = Date.now() - lastPeer < 15000;
    l.classList.toggle("ok", on);
    l.textContent = on ? S.linked : S.notLinked;
  }

  function exportMount() {
    root.dataset.mode = "export";
    slides.forEach((s, k) => {
      s.classList.add("is-current", "instant");
      s.setAttribute("aria-hidden", "false");
      s.querySelectorAll("[data-build]").forEach((b) => b.classList.add("on"));
      s.dataset.index = k;
    });
    cur = 0;
    settleAfter(0);
  }

  function probe() {
    window.DeckProbe = {
      count: () => slides.length,
      go: (i) => { if (MODE === "export") { cur = clamp(i, 0, slides.length - 1); slides[cur].scrollIntoView({ block: "start" }); settleAfter(0); } else show(i, { instant: true, dir: "fwd", step: maxBuild(slides[clamp(i, 0, slides.length - 1)]) }); },
      settled: () => settled(),
      themes: () => themes.map((t) => t.name),
      setTheme: (name) => { applyTheme(name, false); },
      root: () => slides[cur] || null,
      info: (i) => ({ id: defs[i].id, title: defs[i].title, part: defs[i].part || "", time: defs[i].time || 0 }),
    };
  }

  function mount() {
    finishConfig();
    computeParts();
    const host = doc.getElementById("deck") || doc.body;
    buildStage(host);
    applyTheme(root.dataset.theme, false);
    probe();
    if (MODE === "export") { exportMount(); emit("ready", api); return; }
    buildChrome(host);
    if (MODE === "presenter") { pvUi = pvBuild(); pvLoadTimer(); }
    fit();
    addEventListener("resize", fit);
    addEventListener("orientationchange", fit);
    doc.addEventListener("fullscreenchange", () => { fit(); paintChrome(); showBar(); });
    if (window.ResizeObserver) new ResizeObserver(fit).observe(viewport);
    addEventListener("keydown", onKey);
    stage.addEventListener("click", onStageClick);
    viewport.addEventListener("touchstart", onTouchStart, { passive: true });
    viewport.addEventListener("touchend", onTouchEnd, { passive: true });
    bar.addEventListener("click", (e) => { const b = e.target.closest("[data-act]"); if (b) act(b.dataset.act, b); });
    bar.addEventListener("focusin", showBar);
    bar.addEventListener("focusout", showBar);
    addEventListener("mousemove", showBar, { passive: true });
    addEventListener("touchstart", showBar, { passive: true });
    overview.addEventListener("click", (e) => { const item = e.target.closest(".ov-item"); if (item) { closeOverview(); go(+item.dataset.i); } });
    help.addEventListener("click", (e) => { if (!e.target.closest(".card")) help.hidden = true; });
    addEventListener("hashchange", () => { const i = fromHash(); if (i !== cur) go(i); });
    onBus((m) => {
      if (m.type === "state") applyRemote(m);
      else if (m.type === "hello") broadcast();
    });
    const start = () => {
      show(fromHash(), { dir: "fwd", silent: true });
      root.classList.add("ready");
      showBar();
      if (MODE === "presenter") { pvRender(); setInterval(pvTick, 500); setInterval(() => send({ type: "hello" }), 5000); }
      send({ type: "hello" });
      emit("ready", api);
    };
    if (MODE === "presenter") {
      let lastIdx = -1;
      listeners.set("slide", [(d) => { if (d.index !== lastIdx) { lastIdx = d.index; slideEnteredAt = Date.now(); if (!timer.start && !timer.acc && d.index > 0) { timer.start = Date.now(); pvSaveTimer(); } } pvRender(); }, ...(listeners.get("slide") || [])]);
    }
    const ready = () => {
      if (CHECK) loadAudit().then((a) => { audit = a; start(); });
      else start();
    };
    const fonts = doc.fonts && doc.fonts.ready ? doc.fonts.ready : Promise.resolve();
    fonts.then(ready, ready);
  }

  const api = {
    config(o) {
      if (!o) return { ...config };
      Object.assign(config, o);
      return api;
    },
    slide(o) {
      if (!o || typeof o.html !== "string") throw new Error("Deck.slide needs { html }");
      const n = defs.length + 1;
      const d = {
        id: o.id || `slide-${n}`,
        title: o.title || `Slide ${n}`,
        part: o.part || "",
        time: +o.time || 0,
        notes: o.notes || "",
        html: o.html,
        className: o.class || o.className || "",
      };
      if (defs.some((x) => x.id === d.id)) throw new Error(`Deck.slide: duplicate id "${d.id}"`);
      defs.push(d);
      return d;
    },
    on(ev, fn) {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
      return api;
    },
    go,
    next,
    prev,
    setTheme,
    setBlack,
    setStepMode,
    openOverview,
    closeOverview,
    openPresenter,
    fullscreen,
    settled,
    esc,
    get index() { return cur; },
    get step() { return step; },
    get current() { return defs[cur] || null; },
    get slides() { return defs.slice(); },
    get elements() { return slides.slice(); },
    get theme() { return root.dataset.theme; },
    get themes() { return themes.map((t) => t.name); },
    get stepMode() { return stepMode; },
    get mode() { return MODE; },
    get strings() { return S; },
    version: "1.0",
  };
  window.Deck = api;

  if (doc.readyState === "loading") doc.addEventListener("DOMContentLoaded", mount);
  else mount();
})();
