(() => {
  const D = window.TLDeck;
  if (!D || D.mode !== "presenter") return;
  const { CONFIG, meta, maxes, mainCount, lastMain, model, numText, send, onBus } = D;
  const root = document.documentElement;
  const base = location.href.split("#")[0].split("?")[0];
  const TOTAL = CONFIG.talkMinutes * 60;
  const TKEY = "tl-deck-timer";
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const pad = (n) => String(n).padStart(2, "0");
  const mmss = (sec) => `${pad(Math.floor(sec / 60))}:${pad(Math.floor(sec % 60))}`;

  root.classList.add("presenter");
  document.title = "TrustLinkTN Presenter";

  let state = D.fromHash();
  let black = false;
  let linked = 0;
  let digits = "";
  let digitTimer = 0;

  const timer = (() => {
    try { const t = JSON.parse(localStorage.getItem(TKEY) || "null"); if (t && typeof t.acc === "number") return t; } catch { return { start: null, acc: 0 }; }
    return { start: null, acc: 0 };
  })();
  const saveTimer = () => { try { localStorage.setItem(TKEY, JSON.stringify(timer)); } catch { return; } };
  const elapsed = () => (timer.acc + (timer.start ? Date.now() - timer.start : 0)) / 1000;

  const planned = meta.map((m, i) => meta.slice(0, i).reduce((a, x) => a + (x.appendix ? 0 : x.time), 0));

  const ui = document.createElement("div");
  ui.className = "pv-root";
  ui.innerHTML = `
    <header class="pv-top">
      <div class="pv-brand">TrustLink<b>TN</b><span>Presenter</span></div>
      <div class="pv-cell"><span class="k">Slide</span><span class="v small" data-r="slide"></span></div>
      <div class="pv-cell"><span class="k">Build</span><span class="v small" data-r="build"></span></div>
      <div class="pv-cell"><span class="k">Elapsed</span><span class="v" data-r="elapsed">00:00</span></div>
      <div class="pv-cell left" data-r="leftCell"><span class="k">Left of ${pad(CONFIG.talkMinutes)}:00</span><span class="v" data-r="left"></span></div>
      <div class="pv-cell pace" data-r="paceCell"><span class="k">Pace</span><span class="v" data-r="pace"></span></div>
      <div class="pv-cell"><span class="k">Clock</span><span class="v" data-r="clock"></span></div>
      <span class="pv-sp"></span>
      <span class="pv-link" data-r="link">Audience not linked</span>
      <button class="pv-btn" type="button" data-a="timer"></button>
      <button class="pv-btn" type="button" data-a="reset">Reset</button>
    </header>
    <main class="pv-main">
      <section class="pv-left">
        <div class="pv-label"><span>Now</span><b data-r="title"></b><span class="bld" data-r="bld"></span></div>
        <div class="pv-frame"><iframe data-r="cur" title="Current slide" tabindex="-1"></iframe></div>
        <div class="pv-ctrl">
          <button class="pv-btn big" type="button" data-a="prev">← Back</button>
          <button class="pv-btn big" type="button" data-a="next">Next →</button>
          <button class="pv-btn" type="button" data-a="black">Black screen · B</button>
          <button class="pv-btn" type="button" data-a="theme">Theme · T</button>
          <button class="pv-btn" type="button" data-a="qa">Questions · Q</button>
          <button class="pv-btn" type="button" data-a="home">First slide</button>
        </div>
        <div class="pv-up"><p class="pv-label"><span>Coming up</span><span data-r="rest"></span></p><ol data-r="up"></ol></div>
      </section>
      <section class="pv-right">
        <div class="pv-label"><span>Next</span><b data-r="ntitle"></b></div>
        <div class="pv-frame pv-next"><iframe data-r="next" title="Next slide" tabindex="-1"></iframe></div>
        <div class="pv-notes" data-r="notes"></div>
      </section>
    </main>`;
  document.body.prepend(ui);
  const r = (k) => ui.querySelector(`[data-r="${k}"]`);
  const curF = r("cur");
  const nextF = r("next");

  const frames = new Map();
  function frame(el, msg, full) {
    const f = frames.get(el) || { loaded: false, msg: null };
    f.msg = msg;
    frames.set(el, f);
    if (!el.dataset.init) {
      el.dataset.init = "1";
      el.addEventListener("load", () => { f.loaded = true; el.contentWindow.postMessage({ tlEmbed: f.msg }, "*"); });
      el.src = `${base}?embed${full ? "&full" : ""}#${msg.slide + 1}${msg.step ? "." + msg.step : ""}`;
      return;
    }
    if (f.loaded) el.contentWindow.postMessage({ tlEmbed: msg }, "*");
  }

  function noteHtml(text) {
    return esc(text).replace(/\[([^\]]+)\]/g, '<span class="ph">[$1]</span>');
  }

  function render() {
    const i = state.slide;
    const m = meta[i];
    const theme = root.dataset.theme;
    r("slide").textContent = numText(i);
    r("build").textContent = maxes[i] ? `${state.step} / ${maxes[i]}` : "none";
    r("title").textContent = m.label;
    const nx = model.next(state);
    r("bld").textContent = nx.slide === i && nx.step !== state.step ? `next: build ${nx.step} of ${maxes[i]}` : m.time ? `about ${m.time} s` : "";
    const ni = model.nextSlide(i);
    r("ntitle").textContent = ni < 0 ? (i === lastMain ? "End of the talk · Q opens the answers" : "Last answer") : `${numText(ni).split(" / ")[0]} · ${meta[ni].label}`;
    r("notes").innerHTML = m.notes ? noteHtml(m.notes) : '<span class="empty">No notes for this slide.</span>';
    const up = [];
    for (let k = i + 1; k < meta.length && up.length < 5; k += 1) { if (meta[k].appendix !== m.appendix) break; up.push(k); }
    r("up").innerHTML = up.map((k) => `<li><span class="n">${esc(numText(k).split(" / ")[0])}</span><span class="t">${esc(meta[k].label)}</span><span class="s">${meta[k].time ? meta[k].time + " s" : ""}</span></li>`).join("") || "<li class=\"empty\">Nothing after this slide</li>";
    const restSec = m.appendix ? 0 : meta.slice(i).reduce((a, x) => a + (x.appendix ? 0 : x.time), 0);
    r("rest").textContent = restSec ? `${mmss(restSec)} planned from here` : "";
    frame(curF, { slide: i, step: state.step, theme }, false);
    frame(nextF, { slide: ni < 0 ? i : ni, step: 0, theme, full: true }, true);
    ui.querySelector('[data-a="black"]').classList.toggle("on", black);
    ui.querySelector('[data-a="theme"]').textContent = `Theme · ${theme === "light" ? "light" : "dark"} · T`;
    const hash = `#${i + 1}${state.step ? "." + state.step : ""}`;
    if (location.hash !== hash) history.replaceState(null, "", hash);
    tick();
  }

  function tick() {
    const e = elapsed();
    const left = TOTAL - e;
    r("elapsed").textContent = mmss(e);
    r("left").textContent = left >= 0 ? mmss(left) : `+${mmss(-left)}`;
    const cell = r("leftCell");
    cell.classList.toggle("amber", left > 0 && left <= CONFIG.amberMinutes * 60);
    cell.classList.toggle("red", left <= 0);
    const m = meta[state.slide];
    const pc = r("paceCell");
    if (m.appendix) {
      r("pace").textContent = "Q&A";
      pc.classList.remove("behind");
    } else if (!timer.start && !timer.acc) {
      r("pace").textContent = "not started";
      pc.classList.remove("behind");
    } else {
      const d = e - planned[state.slide];
      r("pace").textContent = Math.abs(d) < 20 ? "on time" : d > 0 ? `${mmss(d)} behind` : `${mmss(-d)} ahead`;
      pc.classList.toggle("behind", d > 60);
    }
    const now = new Date();
    r("clock").textContent = `${pad(now.getHours())}:${pad(now.getMinutes())}`;
    ui.querySelector('[data-a="timer"]').textContent = timer.start ? "Pause timer" : timer.acc ? "Resume timer" : "Start timer";
    const l = r("link");
    const on = Date.now() - linked < 15000;
    l.classList.toggle("ok", on);
    l.textContent = on ? "Audience linked" : "Audience not linked";
  }

  function startTimer() {
    if (timer.start) return;
    timer.start = Date.now();
    saveTimer();
  }

  function toggleTimer() {
    if (timer.start) { timer.acc += Date.now() - timer.start; timer.start = null; } else timer.start = Date.now();
    saveTimer();
    tick();
  }

  function resetTimer() {
    timer.start = null;
    timer.acc = 0;
    saveTimer();
    tick();
  }

  function go(t) {
    if (t.slide === state.slide && t.step === state.step) return;
    state = { slide: t.slide, step: t.step };
    if (!timer.start && !timer.acc && (state.slide > 0 || state.step > 0)) startTimer();
    render();
    send({ type: "go", slide: state.slide, step: state.step });
  }

  function setBlack(on) {
    black = on;
    render();
    send({ type: "black", on });
  }

  function setTheme(t) {
    D.setTheme(t, true);
    render();
    send({ type: "theme", theme: t });
  }

  function act(a) {
    if (a === "next") go(model.next(state));
    else if (a === "prev") go(model.prev(state));
    else if (a === "black") setBlack(!black);
    else if (a === "theme") setTheme(root.dataset.theme === "light" ? "dark" : "light");
    else if (a === "qa") go({ slide: mainCount, step: 0 });
    else if (a === "home") go({ slide: 0, step: 0 });
    else if (a === "timer") toggleTimer();
    else if (a === "reset") resetTimer();
  }

  ui.addEventListener("click", (e) => {
    const b = e.target.closest("[data-a]");
    if (!b) return;
    b.blur();
    act(b.dataset.a);
  });

  function setDigits(d) {
    digits = d;
    r("bld").textContent = d ? `go to ${d}` : r("bld").textContent;
    clearTimeout(digitTimer);
    if (d) digitTimer = setTimeout(() => { digits = ""; render(); }, 2600);
  }

  addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key;
    if (/^[0-9]$/.test(k)) { setDigits((digits + k).slice(-2)); e.preventDefault(); return; }
    if (digits && k === "Enter") {
      const n = +digits;
      digits = "";
      if (n >= 1 && n <= meta.length) go({ slide: n - 1, step: 0 });
      else render();
      e.preventDefault();
      return;
    }
    if (e.target && e.target.tagName === "BUTTON" && k === " ") e.target.blur();
    switch (k) {
      case "ArrowRight": case "ArrowDown": case " ": case "PageDown": case "Enter": act("next"); break;
      case "ArrowLeft": case "ArrowUp": case "PageUp": case "Backspace": act("prev"); break;
      case "Home": act("home"); break;
      case "End": go({ slide: lastMain, step: maxes[lastMain] }); break;
      case "b": case "B": case ".": act("black"); break;
      case "t": case "T": act("theme"); break;
      case "q": case "Q": act("qa"); break;
      case "s": case "S": toggleTimer(); break;
      case "m": case "M": D.setManual(!model.manual); render(); break;
      default: return;
    }
    e.preventDefault();
  });

  onBus((m) => {
    if (m.type === "steps") { D.setManual(!!m.manual, true); render(); return; }
    if (m.type !== "state") return;
    linked = Date.now();
    let changed = false;
    if (m.slide !== state.slide || m.step !== state.step) { state = { slide: m.slide, step: m.step }; changed = true; }
    if (m.theme && m.theme !== root.dataset.theme) { D.setTheme(m.theme, true); changed = true; }
    if (!!m.black !== black) { black = !!m.black; changed = true; }
    if (changed) render(); else tick();
  });

  setInterval(tick, 500);
  setInterval(() => send({ type: "hello" }), 5000);
  render();
  send({ type: "hello" });
})();
