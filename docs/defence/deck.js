(() => {
  const CONFIG = {
    web: "http://127.0.0.1:3000",
    app: "http://localhost:8081",
    api: "http://127.0.0.1:8000",
    film: "../../data/demo-video/trustlinktn-demo.mp4",
    shots: "../report/figures/screens/",
    talkMinutes: 20,
    amberMinutes: 3,
  };

  const PARTS = [
    "Part I · The problem",
    "Part II · The solution",
    "Part III · Inside the platform",
    "Part IV · How it was built",
    "Part V · Results",
    "Appendix · Questions",
  ];

  const CHAPTERS = [
    ["00:04", "Checking a store"],
    ["00:50", "A public dispute"],
    ["01:44", "Home and the guide"],
    ["02:35", "A buyer check"],
    ["03:26", "Filing a claim"],
    ["04:38", "A moderator reviews"],
    ["05:57", "The answer and an appeal"],
    ["06:52", "Copied photos, facts"],
    ["07:53", "Delivery companies"],
    ["08:50", "Communities"],
    ["09:56", "The Marché, an order"],
    ["11:44", "Messages"],
    ["12:48", "Ma boutique"],
    ["13:48", "AI assists, people decide"],
    ["14:57", "The phone app"],
    ["16:19", "Arabic, right to left"],
  ];

  const W = 1920;
  const H = 1080;
  const params = new URLSearchParams(location.search);
  const MODE = params.has("presenter") ? "presenter" : params.has("embed") ? "embed" : "deck";
  const root = document.documentElement;
  const $ = (id) => document.getElementById(id);
  const stage = $("stage");
  const beam = $("beam");
  const rail = $("rail");
  const partEl = $("part");
  const numEl = $("num");
  const gotoEl = $("goto");
  const blackout = $("blackout");
  const overview = $("overview");
  const ovbody = $("ovbody");
  const help = $("help");
  const drawer = $("drawer");
  const slides = [...stage.querySelectorAll(".slide")];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const GLYPHS = "ABCDEF0123456789#%&*+=<>/";
  const COUNT_MS = 1600;
  const COUNT_DELAY = 350;
  const SVGNS = "http://www.w3.org/2000/svg";
  const pad = (n) => String(n).padStart(2, "0");
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const fmt = (n) => Math.round(n).toLocaleString("en-US");
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  const meta = slides.map((s) => ({
    label: s.dataset.label || "",
    part: +s.dataset.part || 0,
    time: +s.dataset.time || 0,
    appendix: s.hasAttribute("data-appendix"),
    notes: ((s.querySelector(".notes") || {}).textContent || "").replace(/\s+/g, " ").trim(),
  }));
  const mainCount = meta.filter((m) => !m.appendix).length;
  const lastMain = mainCount - 1;
  const qaCount = slides.length - mainCount - 1;
  const maxes = slides.map((s) => Math.max(0, ...[...s.querySelectorAll("[data-step],[data-only]")].map((e) => +(e.dataset.step ?? e.dataset.only))));

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { return; } },
  };

  const numText = (i) => (meta[i].appendix ? `${i === mainCount ? "Q&A" : "Q" + (i - mainCount)} / ${pad(qaCount)}` : `${pad(i + 1)} / ${pad(mainCount)}`);

  const STEPS_KEY = "tl-deck-steps";
  let manual = store.get(STEPS_KEY) === "manual";
  const model = {
    get manual() { return manual; },
    next(s) {
      if (manual && s.step < maxes[s.slide]) return { slide: s.slide, step: s.step + 1 };
      if (s.slide === lastMain || s.slide === slides.length - 1) return { slide: s.slide, step: manual ? s.step : maxes[s.slide] };
      return { slide: s.slide + 1, step: 0 };
    },
    prev(s) {
      if (manual && s.step > 0) return { slide: s.slide, step: s.step - 1 };
      if (s.slide === mainCount) return { slide: lastMain, step: maxes[lastMain] };
      if (s.slide > 0) return { slide: s.slide - 1, step: maxes[s.slide - 1] };
      return { slide: s.slide, step: s.step };
    },
    nextSlide(i) {
      if (i === lastMain || i === slides.length - 1) return -1;
      return i + 1;
    },
  };

  const target = (key) => {
    if (key === "qa") return mainCount;
    if (key === "end") return lastMain;
    if (key === "demo") return slides.findIndex((s) => s.classList.contains("s-demo"));
    return slides.findIndex((s) => s.id === key);
  };

  function fromHash() {
    const m = /^#(\d+)(?:\.(\d+))?$/.exec(location.hash);
    if (!m) return { slide: 0, step: 0 };
    const slide = clamp(+m[1] - 1, 0, slides.length - 1);
    return { slide, step: clamp(+(m[2] || 0), 0, maxes[slide]) };
  }

  const ID = Math.random().toString(36).slice(2);
  const peers = new Set();
  let channel = null;
  try { channel = new BroadcastChannel("trustlinktn-deck"); } catch { channel = null; }

  function send(msg) {
    const m = { ...msg, from: ID };
    if (channel) { try { channel.postMessage(m); } catch { channel = null; } }
    peers.forEach((w) => {
      try { if (w.closed) peers.delete(w); else w.postMessage({ tlbus: m }, "*"); } catch { peers.delete(w); }
    });
    if (window.opener) { try { if (!window.opener.closed) window.opener.postMessage({ tlbus: m }, "*"); } catch { return; } }
  }

  function onBus(fn) {
    if (channel) channel.addEventListener("message", (e) => { if (e.data && e.data.from !== ID) fn(e.data); });
    addEventListener("message", (e) => {
      const m = e.data && e.data.tlbus;
      if (m && m.from !== ID) { if (e.source && e.source !== window) peers.add(e.source); fn(m); }
    });
  }

  function setTheme(t, quiet) {
    if (t !== "light" && t !== "dark") return;
    root.dataset.theme = t;
    store.set("tl-deck-theme", t);
    paletteCache = null;
    document.querySelectorAll("canvas[data-matrix]").forEach((cv) => cv._repaint && cv._repaint());
    if (!quiet) broadcast();
  }

  function quiet(t) {
    if (!t) return;
    [t.ready, t.updateCallbackDone, t.finished].forEach((p) => { if (p && p.catch) p.catch(() => {}); });
  }

  function toggleTheme() {
    const t = root.dataset.theme === "light" ? "dark" : "light";
    if (!document.startViewTransition || reduce.matches || MODE !== "deck") { setTheme(t); return; }
    try { quiet(document.startViewTransition(() => setTheme(t))); } catch { setTheme(t); }
  }

  function expandShots() {
    document.querySelectorAll("img[data-shot]").forEach((img) => {
      const name = img.dataset.shot;
      const dark = img.cloneNode();
      img.removeAttribute("data-shot");
      dark.removeAttribute("data-shot");
      img.classList.add("for-light");
      dark.classList.add("for-dark");
      img.src = `${CONFIG.shots}${name}.png`;
      dark.src = `${CONFIG.shots}${name}-dark.png`;
      img.after(dark);
    });
  }

  function smooth(p) {
    const f = (v) => v.toFixed(1);
    let d = `M${f(p[0][0])} ${f(p[0][1])}`;
    for (let i = 0; i < p.length - 1; i += 1) {
      const a = p[i - 1] || p[i];
      const b = p[i];
      const c = p[i + 1];
      const e = p[i + 2] || c;
      d += ` C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (e[0] - b[0]) / 6)} ${f(c[1] - (e[1] - b[1]) / 6)} ${f(c[0])} ${f(c[1])}`;
    }
    return d;
  }

  function loop(x0, y0, x1, y1, m) {
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const rx = (x1 - x0) / 2 + m * 1.3;
    const ry = (y1 - y0) / 2 + m;
    const pts = [];
    const n = 44;
    for (let k = 0; k <= n; k += 1) {
      const t = k / n;
      const a = -2.35 + (Math.PI * 2 + 0.62) * t;
      const r = 1 + 0.025 * Math.sin(a * 2 + 0.9) + 0.045 * t;
      pts.push([cx + rx * r * Math.cos(a), cy + ry * r * Math.sin(a) - ry * 0.16 * t]);
    }
    return smooth(pts);
  }

  function under(x0, x1, y) {
    const w = x1 - x0;
    return `M${x0} ${y + 2} C${x0 + w * 0.28} ${y - 3} ${x0 + w * 0.62} ${y + 4} ${x1} ${y - 2}`;
  }

  function marks() {
    document.querySelectorAll("path[data-loop]").forEach((p) => {
      const [x0, y0, x1, y1, m] = p.dataset.loop.split(/\s+/).map(Number);
      p.setAttribute("d", loop(x0, y0, x1, y1, m || 12));
      p.setAttribute("pathLength", "1");
    });
    document.querySelectorAll("path[data-under]").forEach((p) => {
      const [x0, x1, y] = p.dataset.under.split(/\s+/).map(Number);
      p.setAttribute("d", under(x0, x1, y));
      p.setAttribute("pathLength", "1");
    });
  }

  function pens() {
    document.querySelectorAll("svg[data-pen]").forEach((svg) => {
      const host = svg.parentElement;
      const w = host.offsetWidth;
      const h = host.offsetHeight;
      const path = svg.querySelector("path");
      if (svg.dataset.pen === "under") {
        const hh = 34;
        Object.assign(svg.style, { left: "0px", top: `${h - 14}px`, width: `${w}px`, height: `${hh}px` });
        svg.setAttribute("viewBox", `0 0 ${w} ${hh}`);
        path.setAttribute("d", under(4, w - 4, hh / 2));
      } else {
        const mx = 26;
        const my = 18;
        Object.assign(svg.style, { left: `${-mx}px`, top: `${-my}px`, width: `${w + mx * 2}px`, height: `${h + my * 2}px` });
        svg.setAttribute("viewBox", `0 0 ${w + mx * 2} ${h + my * 2}`);
        path.setAttribute("d", loop(mx, my + h * 0.14, mx + w, my + h * 0.92, 8));
      }
      path.setAttribute("pathLength", "1");
    });
  }

  function spots() {
    document.querySelectorAll("path[data-holes]").forEach((p) => {
      const vb = p.ownerSVGElement.viewBox.baseVal;
      let d = `M-4000 -4000H${vb.width + 4000}V${vb.height + 4000}H-4000Z`;
      p.dataset.holes.split(";").forEach((hole) => {
        const [x, y, w, h, r] = hole.trim().split(/\s+/).map(Number);
        d += ` M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
      });
      p.setAttribute("d", d);
    });
  }

  function flows() {
    let idx = 0;
    document.querySelectorAll("path[data-flow]").forEach((p) => {
      const n = +p.dataset.flow || 1;
      const dur = +(p.dataset.dur || 3);
      const d = p.getAttribute("d");
      for (let k = 0; k < n; k += 1) {
        const c = document.createElementNS(SVGNS, "circle");
        c.setAttribute("r", p.dataset.r || "3.2");
        c.setAttribute("class", "pt");
        c.style.offsetPath = `path("${d}")`;
        c.style.animationDuration = `${dur}s`;
        c.style.animationDelay = `${-((dur * k) / n + ((idx * 0.37) % 1) * dur).toFixed(2)}s`;
        p.after(c);
      }
      idx += 1;
    });
  }

  function links() {
    document.querySelectorAll("a[data-link]").forEach((a) => {
      const href = CONFIG[a.dataset.link].replace(/\/$/, "") + (a.dataset.path || "/");
      a.href = href;
      const u = a.querySelector(".lu");
      if (u) u.textContent = a.dataset.link === "web" && a.dataset.path !== "/" ? a.dataset.path : href.replace(/^https?:\/\//, "").replace(/\/$/, "");
    });
  }

  function gantt() {
    document.querySelectorAll(".gantt .gx").forEach((g) => {
      const x0 = 440;
      const wk = 1240 / 22;
      let s = "";
      for (let w = 1; w <= 22; w += 1) {
        const x = (x0 + wk * (w - 1)).toFixed(1);
        s += `<line x1="${x}" y1="34" x2="${x}" y2="312"/><text x="${(x0 + wk * (w - 0.5)).toFixed(1)}" y="22">${w}</text>`;
      }
      s += `<line x1="1680" y1="34" x2="1680" y2="312"/>`;
      g.innerHTML = s;
    });
  }

  function film() {
    const box = document.querySelector(".film");
    if (!box) return;
    const vid = box.querySelector("video");
    const list = box.querySelector(".chapters");
    const note = box.querySelector(".nofilm p");
    const secs = (t) => { const [m, s] = t.split(":").map(Number); return m * 60 + s; };
    list.innerHTML = CHAPTERS.map(([t, title], i) => `<li><button type="button" data-t="${secs(t)}"><span class="t">${t}</span><span>${i + 1}. ${esc(title)}</span></button></li>`).join("");
    const buttons = [...list.querySelectorAll("button")];
    if (MODE !== "deck") {
      box.classList.add("missing");
      note.textContent = "Backup film";
      return;
    }
    const poster = box.querySelector(".poster");
    const sub = poster.querySelector(".pt2");
    vid.addEventListener("error", () => box.classList.add("missing"));
    vid.addEventListener("loadedmetadata", () => {
      box.classList.remove("missing");
      const d = vid.duration;
      if (isFinite(d)) sub.textContent = `${Math.floor(d / 60)}:${String(Math.floor(d % 60)).padStart(2, "0")} · 16 chapters · plays here if the live demo fails`;
    });
    vid.addEventListener("play", () => box.classList.add("playing"));
    poster.addEventListener("click", () => {
      const p = vid.play();
      if (p && p.catch) p.catch(() => {});
      poster.blur();
    });
    vid.addEventListener("timeupdate", () => {
      let k = -1;
      buttons.forEach((b, i) => { if (vid.currentTime + 0.25 >= +b.dataset.t) k = i; });
      buttons.forEach((b, i) => b.classList.toggle("cur", i === k));
    });
    list.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-t]");
      if (!b || box.classList.contains("missing")) return;
      vid.currentTime = +b.dataset.t;
      const p = vid.play();
      if (p && p.catch) p.catch(() => {});
      b.blur();
    });
    vid.src = CONFIG.film;
  }

  let paletteCache = null;
  function palette() {
    if (!paletteCache) {
      const cs = getComputedStyle(root);
      paletteCache = ["--m0", "--m1", "--m2", "--m3", "--m4", "--red"].map((v) => cs.getPropertyValue(v).trim() || "#888");
    }
    return paletteCache;
  }

  function dotsGeom(cv) {
    const sizes = cv.dataset.matrix.split(",").map(Number);
    const rows = +cv.dataset.rows;
    const gap = +(cv.dataset.gap || 1);
    const starts = [];
    let acc = 0;
    sizes.forEach((n) => { starts.push(acc); acc += Math.ceil(n / rows) + gap; });
    const span = acc - gap;
    const w = 1680;
    const pitch = w / span;
    return { sizes, rows, starts, span, w, h: Math.round(rows * pitch), pitch, dot: pitch * 0.66 };
  }

  function dotsPaint(cv, g, alpha, sweep) {
    if (cv.width !== g.w * 2) {
      cv.width = g.w * 2;
      cv.height = g.h * 2;
      cv.style.height = `${g.h}px`;
    }
    const ctx = cv.getContext("2d");
    const col = palette();
    ctx.setTransform(2, 0, 0, 2, 0, 0);
    ctx.clearRect(0, 0, g.w, g.h);
    ctx.globalAlpha = 1;
    ctx.fillStyle = col[0];
    g.sizes.forEach((n, k) => {
      for (let i = 0; i < n; i += 1) ctx.fillRect((g.starts[k] + Math.floor(i / g.rows)) * g.pitch, (i % g.rows) * g.pitch, g.dot, g.dot);
    });
    g.sizes.forEach((n, k) => {
      ctx.fillStyle = col[k + 1];
      for (let i = 0; i < n; i += 1) {
        const c = Math.floor(i / g.rows);
        const r = i % g.rows;
        const a = alpha(k, c, r);
        if (a <= 0) continue;
        ctx.globalAlpha = a;
        ctx.fillRect((g.starts[k] + c) * g.pitch, r * g.pitch, g.dot, g.dot);
      }
    });
    if (sweep !== null) {
      ctx.fillStyle = col[5];
      g.sizes.forEach((n, k) => {
        for (let i = 0; i < n; i += 1) {
          const gc = g.starts[k] + Math.floor(i / g.rows);
          const d = Math.abs(gc - sweep);
          if (d >= 7) continue;
          ctx.globalAlpha = (1 - d / 7) * 0.95;
          ctx.fillRect(gc * g.pitch, (i % g.rows) * g.pitch, g.dot, g.dot);
        }
      });
    }
    ctx.globalAlpha = 1;
  }

  function dotsStatic(cv) {
    dotsPaint(cv, dotsGeom(cv), () => 1, null);
  }

  function dotsInit(cv) {
    const slide = cv.closest(".slide");
    const g = dotsGeom(cv);
    slide.querySelectorAll("[data-suite]").forEach((el) => { el.style.left = `${(g.starts[+el.dataset.suite] * g.pitch).toFixed(1)}px`; });
    const lit = g.sizes.map(() => ({ on: false, t0: 0 }));
    let raf = 0;
    const frame = (t) => {
      const all = lit.every((l) => l.on);
      const anim = lit.some((l) => l.on && t - l.t0 < 2800);
      const sweepOn = all && !reduce.matches && slide.classList.contains("current") && !slide.classList.contains("full");
      const sweep = sweepOn ? ((t / 1000) * 110) % (g.span + 80) - 40 : null;
      dotsPaint(cv, g, (k, c, r) => {
        const l = lit[k];
        if (!l.on) return 0;
        if (reduce.matches) return 1;
        return clamp((t - l.t0 - (c * 6 + r * 9)) / 280, 0, 1);
      }, sweep);
      raf = slide.classList.contains("current") && (anim || sweepOn) ? requestAnimationFrame(frame) : 0;
    };
    cv._set = (step, instant) => {
      const t = performance.now();
      lit.forEach((l, k) => {
        const want = step >= k + 1;
        if (want && !l.on) { l.on = true; l.t0 = instant ? -1e9 : t + 150; } else if (!want) l.on = false;
      });
      if (!raf) raf = requestAnimationFrame(frame);
    };
    cv._repaint = () => { if (!raf) raf = requestAnimationFrame(frame); };
    dotsPaint(cv, g, () => 0, null);
  }

  function rectIn(el, slide, scale) {
    const a = el.getBoundingClientRect();
    const b = slide.getBoundingClientRect();
    return { x: (a.left - b.left) / scale, y: (a.top - b.top) / scale, w: a.width / scale, h: a.height / scale };
  }

  function prime() {
    const scale = stage.getBoundingClientRect().width / W || 1;
    slides.forEach((slide) => {
      slide.querySelectorAll(".sr").forEach((el) => {
        const r = rectIn(el, slide, scale);
        const mid = r.y + Math.min(r.h, 220) / 2;
        el.style.setProperty("--d", `${Math.round(clamp(mid, 0, H) * 0.885 + 40)}ms`);
      });
      const tn = slide.querySelector(".tn");
      slide.querySelectorAll(".laser").forEach((laser) => {
        const host = tn || slide.querySelector(".thanks");
        if (!host) return;
        const r = rectIn(host, slide, scale);
        laser.style.setProperty("--hx", `${Math.round(tn ? r.x + r.w / 2 + 104 : r.x + r.w - 140)}px`);
      });
    });
    pens();
  }

  const replay = (el, cls) => {
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
  };

  function decode(el, play, delay = 0, text) {
    if (text !== undefined) el.dataset.text = text;
    const final = el.dataset.text ?? (el.dataset.text = el.textContent);
    const tok = (el._tok = (el._tok || 0) + 1);
    if (!play || reduce.matches) { el.textContent = final; return; }
    const chars = [...final];
    const dur = Math.min(1000, 280 + chars.length * 42);
    const scramble = (n) => chars.map((c, i) => (i < n || c === " " || c === "·" ? c : GLYPHS[(Math.random() * GLYPHS.length) | 0])).join("");
    el.textContent = scramble(0);
    let t0 = null;
    let last = 0;
    const tick = (t) => {
      if (el._tok !== tok) return;
      if (t0 === null) t0 = t + delay;
      const p = clamp((t - t0) / dur, 0, 1);
      if (p >= 1) { el.textContent = final; return; }
      if (t - last > 45) { el.textContent = scramble(Math.floor(p * chars.length)); last = t; }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function count(el, play, delay) {
    const to = +el.dataset.to;
    const tok = (el._tok = (el._tok || 0) + 1);
    if (!play || reduce.matches) { el.textContent = fmt(to); return; }
    el.textContent = "0";
    let t0 = null;
    const ease = (p) => 1 - Math.pow(1 - p, 3);
    const tick = (t) => {
      if (el._tok !== tok) return;
      if (t0 === null) t0 = t + delay;
      const p = clamp((t - t0) / COUNT_MS, 0, 1);
      el.textContent = fmt(ease(p) * to);
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  function effects(scope, play) {
    scope.querySelectorAll("[data-fx]").forEach((el) => {
      const rv = el.closest(".rv");
      const i = rv ? +rv.style.getPropertyValue("--i") || 0 : 0;
      if (el.dataset.fx === "decode") decode(el, play, 380 + i * 110);
      if (el.dataset.fx === "count") count(el, play, COUNT_DELAY);
    });
  }

  function totals(slide, s, play) {
    slide.querySelectorAll("[data-total]").forEach((el) => {
      const list = el.dataset.total.split("|").map(Number);
      const to = list[Math.min(s, list.length - 1)];
      const from = el._v ?? to;
      cancelAnimationFrame(el._raf);
      if (!play || reduce.matches || from === to) { el._v = to; el.textContent = fmt(to); return; }
      const t0 = performance.now() + 150;
      const tick = (t) => {
        const p = clamp((t - t0) / 1300, 0, 1);
        const e = 1 - Math.pow(1 - p, 4);
        el._v = from + (to - from) * e;
        el.textContent = fmt(el._v);
        if (p < 1) el._raf = requestAnimationFrame(tick);
      };
      el._raf = requestAnimationFrame(tick);
    });
  }

  function camera(slide, s, last) {
    slide.querySelectorAll("[data-cams]").forEach((dev) => {
      const cam = dev.querySelector(".cam");
      if (!cam) return;
      const list = dev.dataset.cams.split("|").map((c) => c.trim().split(/\s+/).map(Number));
      const [x, y, w, h] = last ? list[list.length - 1] : list[Math.min(s, list.length - 1)];
      const view = cam.parentElement;
      const vw = view.offsetWidth;
      const vh = view.offsetHeight;
      const iw = cam.offsetWidth;
      const ih = cam.offsetHeight;
      if (!vw || !vh || !iw || !ih) return;
      const k = Math.min(vw / w, vh / h);
      const tx = clamp(vw / 2 - k * (x + w / 2), Math.min(0, vw - k * iw), Math.max(0, (vw - k * iw) / 2));
      const ty = clamp(vh / 2 - k * (y + h / 2), Math.min(0, vh - k * ih), Math.max(0, (vh - k * ih) / 2));
      cam.style.transform = `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${k.toFixed(4)})`;
      view.style.setProperty("--cs", k.toFixed(4));
    });
  }

  function emit(slide, name, detail) {
    try { slide.dispatchEvent(new CustomEvent(name, { detail })); } catch { return; }
  }

  function finalize(slide, i) {
    const s = maxes[i];
    emit(slide, "tl:final", { step: s, max: s });
    slide.dataset.at = s;
    slide.classList.add("at-end");
    slide.querySelectorAll("[data-step]").forEach((el) => { el.classList.add("on"); el.classList.remove("now", "go"); });
    slide.querySelectorAll("[data-only]").forEach((el) => el.classList.toggle("on", +el.dataset.only === s));
    slide.querySelectorAll("[data-fx]").forEach((el) => {
      el._tok = (el._tok || 0) + 1;
      if (el.dataset.fx === "count") el.textContent = fmt(+el.dataset.to);
      else if (el.dataset.text) el.textContent = el.dataset.text;
    });
    slide.querySelectorAll("[data-total]").forEach((el) => {
      const list = el.dataset.total.split("|");
      el.textContent = fmt(+list[list.length - 1]);
    });
    slide.querySelectorAll("canvas[data-matrix]").forEach(dotsStatic);
    camera(slide, s, true);
  }

  let cur = -1;
  let step = 0;
  let busy = false;
  let black = false;
  const AUTO_FIRST = 650;
  const AUTO_MS = 750;
  let autoTok = 0;

  function autoplay() {
    const tok = (autoTok += 1);
    if (manual || MODE !== "deck" || cur < 0 || step >= maxes[cur]) return;
    const at = cur;
    const tick = () => {
      if (tok !== autoTok || manual || cur !== at) return;
      if (busy) { setTimeout(tick, 120); return; }
      if (step >= maxes[cur]) return;
      run(cur, reduce.matches ? maxes[cur] : step + 1, "forward", false);
      if (step < maxes[cur]) setTimeout(tick, AUTO_MS);
    };
    setTimeout(tick, reduce.matches ? 0 : AUTO_FIRST);
  }

  function setManual(on, quiet) {
    manual = !!on;
    store.set(STEPS_KEY, manual ? "manual" : "auto");
    root.dataset.steps = manual ? "manual" : "auto";
    ctlPaint();
    if (!manual) autoplay();
    if (!quiet) send({ type: "steps", manual });
  }

  function apply(mode) {
    const slide = slides[cur];
    slide.dataset.at = step;
    slide.classList.toggle("at-end", step === maxes[cur]);
    slide.querySelectorAll("[data-step]").forEach((el) => {
      const k = +el.dataset.step;
      const on = k <= step;
      const was = el.classList.contains("on");
      el.classList.toggle("on", on);
      el.classList.toggle("now", k === step);
      if (!on) {
        el.classList.remove("go");
        el.querySelectorAll("[data-fx]").forEach((f) => { f._tok = (f._tok || 0) + 1; });
      } else if (!was) {
        if (mode === "forward") { replay(el, "go"); effects(el, true); } else { el.classList.remove("go"); effects(el, false); }
      }
    });
    slide.querySelectorAll("[data-only]").forEach((el) => el.classList.toggle("on", +el.dataset.only === step));
    if (mode === "forward" || mode === "backward") slide.querySelectorAll("[data-rescan]").forEach((el) => replay(el, "go"));
    camera(slide, step, false);
    totals(slide, step, mode === "forward");
    slide.querySelectorAll("canvas[data-matrix]").forEach((cv) => cv._set && cv._set(step, mode !== "forward"));
  }

  function railBuild() {
    if (!rail) return;
    const groups = new Map();
    slides.forEach((s, i) => {
      const key = meta[i].appendix ? "a" : meta[i].part;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(i);
    });
    rail.innerHTML = [...groups.entries()].map(([k, g]) => `<span class="grp${k === "a" ? " ap" : ""}">${g.map((i) => `<i data-i="${i}"></i>`).join("")}</span>`).join("");
  }

  function railPaint() {
    if (!rail) return;
    const inApp = meta[cur].appendix;
    rail.querySelectorAll(".grp").forEach((g) => { g.style.display = g.classList.contains("ap") === inApp ? "" : "none"; });
    rail.querySelectorAll("i").forEach((t) => {
      const i = +t.dataset.i;
      t.className = i < cur ? "done" : i === cur ? "cur" : "";
      t.style.setProperty("--p", maxes[i] ? (i === cur ? step / maxes[i] : 1) : 1);
    });
  }

  function chrome(changed) {
    const m = meta[cur];
    stage.dataset.chrome = slides[cur].dataset.chrome || "";
    if (changed) {
      const p = PARTS[m.part] || "";
      if (partEl.dataset.text !== p) decode(partEl, MODE === "deck", 60, p);
    }
    numEl.textContent = numText(cur);
    ctlPaint();
    railPaint();
    if (!drawer.hidden) drawerPaint();
    const hash = `#${cur + 1}${step ? "." + step : ""}`;
    if (location.hash !== hash) history.replaceState(null, "", hash);
  }

  function leaving(slide) {
    slide.querySelectorAll("video").forEach((v) => { if (!v.paused) v.pause(); });
    emit(slide, "tl:leave", {});
  }

  function run(n, s, how, changed) {
    const prevSlide = cur >= 0 ? slides[cur] : null;
    cur = n;
    step = s;
    const slide = slides[cur];
    if (changed) {
      if (prevSlide) leaving(prevSlide);
      slide.classList.remove("full");
      slide.classList.add("instant");
      slide.querySelectorAll("[data-step]").forEach((el) => el.classList.remove("on", "now", "go"));
      apply("instant");
      void slide.offsetWidth;
      slide.classList.remove("instant");
      slides.forEach((x) => {
        const on = x === slide;
        x.classList.toggle("current", on);
        x.setAttribute("aria-hidden", on ? "false" : "true");
      });
      if (how === "enter") {
        replay(slide, "enter");
        if (!reduce.matches) replay(beam, "run");
      } else {
        slide.classList.remove("enter");
      }
    } else {
      apply(how);
    }
    chrome(changed);
    broadcast();
    emit(slide, "tl:step", { step, max: maxes[cur], mode: how, entered: changed, reduce: reduce.matches });
    if (changed) autoplay();
  }

  function vtPair(a, b) {
    const A = slides[a];
    const B = slides[b];
    const wm = $("wm");
    for (const el of A.querySelectorAll("[data-vt]")) {
      const key = el.dataset.vt;
      let to = B.querySelector(`[data-vt="${key}"]`);
      if (!to && key === "brand" && !B.dataset.chrome) to = wm;
      if (to) return [el, to];
    }
    if (!A.dataset.chrome) {
      const to = B.querySelector('[data-vt="brand"]');
      if (to) return [wm, to];
    }
    return null;
  }

  let navTok = 0;
  let want = null;
  const queued = [];
  const aim = () => (busy && want ? want : { slide: cur, step });

  function flush() {
    requestAnimationFrame(() => queued.splice(0).forEach((f) => f()));
  }

  function show(n, s, how = "enter") {
    n = clamp(n, 0, slides.length - 1);
    s = clamp(s, 0, maxes[n]);
    want = { slide: n, step: s };
    const changed = n !== cur;
    const tok = (navTok += 1);
    const pair = changed && !busy && cur >= 0 && how === "enter" && MODE === "deck" && !reduce.matches && document.startViewTransition ? vtPair(cur, n) : null;
    if (!pair) { run(n, s, how, changed); return; }
    const [from, to] = pair;
    busy = true;
    root.classList.add("vt-nav");
    from.style.viewTransitionName = "tl-shared";
    let t;
    try {
      t = document.startViewTransition(() => {
        from.style.viewTransitionName = "";
        busy = false;
        if (tok !== navTok) { flush(); return; }
        run(n, s, how, changed);
        to.style.viewTransitionName = "tl-shared";
        flush();
      });
    } catch {
      from.style.viewTransitionName = "";
      busy = false;
      root.classList.remove("vt-nav");
      run(n, s, how, changed);
      return;
    }
    const done = () => { to.style.viewTransitionName = ""; from.style.viewTransitionName = ""; root.classList.remove("vt-nav"); busy = false; };
    quiet(t);
    t.finished.then(done, done);
  }

  function howTo(n, s) {
    if (n === cur) return s >= step ? "forward" : "backward";
    if (n === cur + 1 && s === 0) return "enter";
    if (n < cur && s === maxes[n]) return "back";
    return "enter";
  }

  function next() {
    if (busy) { queued.push(next); return; }
    const t = model.next({ slide: cur, step });
    if (t.slide === cur && t.step === step) return;
    show(t.slide, t.step, t.slide === cur ? "forward" : "enter");
  }

  function prev() {
    if (busy) { queued.push(prev); return; }
    const t = model.prev({ slide: cur, step });
    if (t.slide === cur && t.step === step) return;
    show(t.slide, t.step, t.slide === cur ? "backward" : "back");
  }

  function jump(i, s = 0) {
    if (i < 0) return;
    show(i, s, i === cur ? howTo(i, s) : "enter");
  }

  function setBlack(on, quiet) {
    black = on;
    blackout.classList.toggle("on", on);
    if (!quiet) broadcast();
  }

  function broadcast() {
    if (MODE !== "deck" || cur < 0) return;
    send({ type: "state", slide: cur, step, theme: root.dataset.theme, black });
  }

  function fullscreen() {
    try {
      const p = document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen();
      if (p && p.catch) p.catch(() => {});
    } catch { return; }
  }

  let presenterWin = null;
  function openPresenter() {
    const url = `${location.href.split("#")[0].split("?")[0]}?presenter#${cur + 1}${step ? "." + step : ""}`;
    presenterWin = window.open(url, "tl-presenter", "popup,width=1440,height=900");
    if (presenterWin) peers.add(presenterWin);
  }

  const ctl = $("ctl");
  const ctlNum = $("ctlnum");
  const ctlSteps = $("ctlsteps");
  const ctlFs = $("ctlfs");
  const ctlFsIcon = $("ctlfsicon");
  let ctlTimer = 0;

  function ctlPaint() {
    if (!ctl) return;
    if (ctlNum && cur >= 0) ctlNum.textContent = `${cur + 1} / ${slides.length}`;
    if (ctlSteps) ctlSteps.textContent = manual ? "Builds: by key" : "Builds: auto";
    const full = !!document.fullscreenElement;
    if (ctlFs) ctlFs.textContent = full ? "Exit full screen" : "Full screen";
    if (ctlFsIcon) ctlFsIcon.setAttribute("href", full ? "#i-shrink" : "#i-expand");
    const fsBtn = ctl.querySelector('[data-ctl="fullscreen"]');
    if (fsBtn) fsBtn.setAttribute("aria-pressed", full ? "true" : "false");
  }

  function ctlShow() {
    if (!ctl || MODE !== "deck") return;
    ctl.classList.remove("hide");
    clearTimeout(ctlTimer);
    ctlTimer = setTimeout(() => {
      if (ctl.matches(":hover") || ctl.contains(document.activeElement)) { ctlShow(); return; }
      ctl.classList.add("hide");
    }, 2500);
  }

  function ctlAct(a) {
    if (a === "prev") prev();
    else if (a === "next") next();
    else if (a === "overview") openOverview();
    else if (a === "fullscreen") fullscreen();
    else if (a === "theme") toggleTheme();
    else if (a === "presenter") openPresenter();
    else if (a === "steps") setManual(!manual);
    else if (a === "help") help.hidden = false;
  }

  function fit() {
    const s = Math.min(innerWidth / W, innerHeight / H);
    stage.style.transform = `translate(${((innerWidth - W * s) / 2).toFixed(2)}px, ${((innerHeight - H * s) / 2).toFixed(2)}px) scale(${s.toFixed(5)})`;
    if (!overview.hidden) ovScale();
  }

  let digits = "";
  let digitTimer = 0;
  function setDigits(d) {
    digits = d;
    gotoEl.textContent = d ? `Go ${d}` : "";
    gotoEl.classList.toggle("on", !!d);
    clearTimeout(digitTimer);
    if (d) digitTimer = setTimeout(() => setDigits(""), 2600);
  }

  function drawerPaint() {
    drawer.innerHTML = `<span class="mono">${esc(numText(cur))} · ${esc(meta[cur].label)}${meta[cur].time ? ` · about ${meta[cur].time} s` : ""}</span>${esc(meta[cur].notes)}`;
  }

  function toggleDrawer() {
    drawer.hidden = !drawer.hidden;
    if (!drawer.hidden) drawerPaint();
  }

  let ovBuilt = false;
  let ovSel = 0;

  function makeClone(i) {
    const c = slides[i].cloneNode(true);
    c.removeAttribute("id");
    c.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id"));
    c.querySelectorAll(".notes").forEach((x) => x.remove());
    c.querySelectorAll("video").forEach((x) => x.remove());
    c.querySelectorAll("a,button").forEach((x) => { x.setAttribute("tabindex", "-1"); x.removeAttribute("href"); });
    c.querySelectorAll("[data-vt]").forEach((x) => { x.removeAttribute("data-vt"); x.style.viewTransitionName = ""; });
    c.classList.remove("enter", "instant", "full");
    c.classList.add("current", "full");
    c.setAttribute("aria-hidden", "true");
    const film = c.querySelector(".film");
    if (film) { film.classList.add("missing"); const p = film.querySelector(".nofilm p"); if (p) p.textContent = "Backup film"; }
    return c;
  }

  function buildOverview() {
    const groups = new Map();
    slides.forEach((s, i) => {
      const p = meta[i].part;
      if (!groups.has(p)) groups.set(p, []);
      groups.get(p).push(i);
    });
    ovbody.innerHTML = "";
    groups.forEach((list, p) => {
      const sec = document.createElement("section");
      sec.className = "ov-part";
      sec.innerHTML = `<h4>${esc(PARTS[p] || "")}</h4><div class="ov-grid"></div>`;
      const grid = sec.querySelector(".ov-grid");
      list.forEach((i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "ov-item";
        b.dataset.i = i;
        b.setAttribute("aria-label", `${numText(i)} ${meta[i].label}`);
        b.innerHTML = `<div class="ov-frame"><div class="stage ov-stage"><div class="bg"></div></div></div><div class="ov-cap"><span class="mono">${esc(numText(i).split(" / ")[0])}</span><span>${esc(meta[i].label)}</span></div>`;
        b.querySelector(".ov-stage").appendChild(makeClone(i));
        grid.appendChild(b);
      });
      ovbody.appendChild(sec);
    });
    ovBuilt = true;
  }

  function ovScale() {
    ovbody.querySelectorAll(".ov-frame").forEach((f) => {
      const st = f.querySelector(".ov-stage");
      st.style.transform = `scale(${(f.clientWidth / W).toFixed(5)})`;
    });
  }

  function ovFinalize() {
    ovbody.querySelectorAll(".ov-item").forEach((b) => {
      const slide = b.querySelector(".slide");
      if (!slide || slide._final) return;
      finalize(slide, +b.dataset.i);
      slide._final = true;
    });
  }

  function ovMark() {
    ovbody.querySelectorAll(".ov-item").forEach((b) => {
      const i = +b.dataset.i;
      b.classList.toggle("cur", i === cur);
      b.classList.toggle("sel", i === ovSel);
    });
  }

  function openOverview() {
    if (!ovBuilt) buildOverview();
    overview.hidden = false;
    ovScale();
    ovFinalize();
    ovSel = cur;
    ovMark();
    const el = ovbody.querySelector(`.ov-item[data-i="${cur}"]`);
    if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: "center" }); }
  }

  function closeOverview() {
    overview.hidden = true;
  }

  function ovKey(e) {
    const k = e.key;
    const items = [...ovbody.querySelectorAll(".ov-item")];
    if (k === "Escape" || k === "g" || k === "G") { closeOverview(); e.preventDefault(); return; }
    if (k === "Enter" || k === " ") { closeOverview(); jump(ovSel); e.preventDefault(); return; }
    let d = 0;
    if (k === "ArrowRight") d = 1;
    else if (k === "ArrowLeft") d = -1;
    else if (k === "ArrowDown" || k === "ArrowUp") {
      const curEl = items[ovSel];
      const r = curEl.getBoundingClientRect();
      const cands = items.map((el, i) => ({ i, r: el.getBoundingClientRect() })).filter((o) => (k === "ArrowDown" ? o.r.top > r.top + 5 : o.r.top < r.top - 5));
      if (cands.length) {
        const rowTop = k === "ArrowDown" ? Math.min(...cands.map((o) => o.r.top)) : Math.max(...cands.map((o) => o.r.top));
        const row = cands.filter((o) => Math.abs(o.r.top - rowTop) < 5);
        row.sort((a, b) => Math.abs(a.r.left - r.left) - Math.abs(b.r.left - r.left));
        ovSel = row[0].i;
      }
    } else return;
    if (d) ovSel = clamp(ovSel + d, 0, items.length - 1);
    ovMark();
    items[ovSel].focus({ preventScroll: true });
    items[ovSel].scrollIntoView({ block: "nearest" });
    e.preventDefault();
  }

  function printPrep() {
    slides.forEach((s, i) => {
      s.classList.remove("enter", "instant");
      s.classList.add("full");
      finalize(s, i);
      if (!s.querySelector(".pchrome")) s.appendChild(printChrome(i));
    });
    pinsOut();
    stage.dataset.chrome = "";
    root.classList.add("printing");
    return Promise.all([...document.images].map((im) => (im.decode ? im.decode().catch(() => null) : null))).then(() => slides.length);
  }

  function pinsOut() {
    document.querySelectorAll(".stage .cam > .pin").forEach((pin) => {
      const cam = pin.parentElement;
      const view = cam.parentElement;
      const m = /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([-\d.]+)\)/.exec(cam.style.transform || "");
      const [tx, ty, k] = m ? [+m[1], +m[2], +m[3]] : [0, 0, 1];
      pin._home = { cam, left: pin.style.left, top: pin.style.top };
      pin.style.left = `${(tx + k * parseFloat(pin.style.left)).toFixed(1)}px`;
      pin.style.top = `${(ty + k * parseFloat(pin.style.top)).toFixed(1)}px`;
      view.appendChild(pin);
    });
  }

  function pinsHome() {
    document.querySelectorAll(".stage .view > .pin").forEach((pin) => {
      if (!pin._home) return;
      pin.style.left = pin._home.left;
      pin.style.top = pin._home.top;
      pin._home.cam.appendChild(pin);
      pin._home = null;
    });
  }

  function printDone() {
    pinsHome();
    slides.forEach((s) => {
      s.classList.remove("full");
      s.querySelectorAll(".pchrome").forEach((x) => x.remove());
    });
    root.classList.remove("printing");
    const c = cur;
    const st = step;
    cur = -1;
    run(c, st, "instant", true);
  }

  function printChrome(i) {
    const m = meta[i];
    const d = document.createElement("div");
    d.className = "chrome pchrome";
    d.setAttribute("aria-hidden", "true");
    d.innerHTML = `<i class="corner tl"></i><i class="corner tr"></i><i class="corner bl"></i><i class="corner br"></i><div class="ch-tl"><span class="wm">TrustLink<b>TN</b></span><span class="mono sep">/</span><span class="mono">${esc(PARTS[m.part] || "")}</span></div><div class="ch-tr mono"><span class="num">${esc(numText(i))}</span><i class="live"></i></div><div class="ch-bl mono">Ghazi Slema · Esprit School of Business</div>`;
    return d;
  }

  function onKey(e) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key;
    const tag = e.target && e.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    if (!overview.hidden) { ovKey(e); return; }
    if (!help.hidden) {
      if (k === "Escape" || k === "?" || k === "h" || k === "H") { help.hidden = true; e.preventDefault(); }
      return;
    }
    if (/^[0-9]$/.test(k)) { setDigits((digits + k).slice(-2)); e.preventDefault(); return; }
    if (digits && k === "Enter") {
      const n = +digits;
      setDigits("");
      if (n >= 1 && n <= slides.length) jump(n - 1);
      e.preventDefault();
      return;
    }
    if (digits && k === "Backspace") { setDigits(digits.slice(0, -1)); e.preventDefault(); return; }
    if (digits && k === "Escape") { setDigits(""); e.preventDefault(); return; }
    if (tag === "BUTTON" && k === "Enter" && stage.contains(document.activeElement)) return;
    if (tag === "BUTTON" && k === " ") document.activeElement.blur();
    if (tag === "VIDEO" && (k === " " || k === "ArrowLeft" || k === "ArrowRight")) return;
    const nav = ["ArrowRight", "ArrowDown", " ", "PageDown", "Enter", "ArrowLeft", "ArrowUp", "PageUp", "Backspace", "Home", "End"];
    if (black && nav.includes(k)) { setBlack(false); e.preventDefault(); return; }
    switch (k) {
      case "ArrowRight": case "ArrowDown": case " ": case "PageDown": case "Enter": next(); break;
      case "ArrowLeft": case "ArrowUp": case "PageUp": case "Backspace": prev(); break;
      case "Home": jump(0); break;
      case "End": show(lastMain, maxes[lastMain], "enter"); break;
      case "g": case "G": case "Escape": openOverview(); break;
      case "f": case "F": fullscreen(); break;
      case "m": case "M": case "s": case "S": setManual(!manual); break;
      case "t": case "T": toggleTheme(); break;
      case "b": case "B": case ".": setBlack(!black); break;
      case "p": case "P": openPresenter(); break;
      case "q": case "Q": jump(mainCount); break;
      case "n": case "N": toggleDrawer(); break;
      case "h": case "H": case "?": help.hidden = false; break;
      default: return;
    }
    e.preventDefault();
  }

  function onClick(e) {
    const go = e.target.closest("[data-go]");
    if (go && stage.contains(go)) { e.preventDefault(); go.blur(); jump(target(go.dataset.go)); return; }
    if (e.target.closest("a,button,video,.film,input,select,textarea")) return;
    if (e.button !== 0) return;
    next();
  }

  const api = {
    CONFIG, PARTS, meta, maxes, mainCount, lastMain, qaCount, model, numText, fromHash, send, onBus, setTheme, target,
    mode: MODE,
  };
  api.setManual = setManual;
  window.TLDeck = api;

  if (MODE === "presenter") return;

  if (MODE === "embed") root.classList.add("embed");
  expandShots();
  marks();
  spots();
  flows();
  links();
  gantt();
  film();
  railBuild();
  document.querySelectorAll("canvas[data-matrix]").forEach(dotsInit);
  fit();
  addEventListener("resize", fit);

  if (MODE === "deck" && ctl) {
    ctl.hidden = false;
    root.dataset.steps = manual ? "manual" : "auto";
    ctl.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ctl]");
      if (!b) return;
      e.stopPropagation();
      b.blur();
      ctlAct(b.dataset.ctl);
      ctlShow();
    });
    addEventListener("mousemove", ctlShow, { passive: true });
    addEventListener("touchstart", ctlShow, { passive: true });
    ctl.addEventListener("focusin", ctlShow);
    document.addEventListener("fullscreenchange", () => { ctlPaint(); fit(); });
    ctlPaint();
  }

  window.DeckProbe = {
    count: () => slides.length,
    go: (i) => show(i, maxes[i], "instant"),
    settled: () => new Promise((resolve) => setTimeout(resolve, 900)),
    themes: () => ["dark", "light"],
    setTheme: (name) => setTheme(name, true),
  };

  if (MODE === "deck") {
    addEventListener("keydown", onKey);
    document.addEventListener("click", (e) => {
      if (!overview.hidden) {
        const item = e.target.closest(".ov-item");
        if (item) { closeOverview(); jump(+item.dataset.i); }
        return;
      }
      if (!help.hidden) { help.hidden = true; return; }
      if (stage.contains(e.target)) onClick(e);
    });
    addEventListener("hashchange", () => {
      const t = fromHash();
      const w = aim();
      if (t.slide !== w.slide || t.step !== w.step) show(t.slide, t.step, howTo(t.slide, t.step));
    });
    addEventListener("beforeprint", printPrep);
    addEventListener("afterprint", printDone);
    onBus((m) => {
      if (m.type === "go") {
        const s = clamp(m.step, 0, maxes[clamp(m.slide, 0, slides.length - 1)]);
        const w = aim();
        if (m.slide !== w.slide || s !== w.step) show(m.slide, s, howTo(m.slide, s));
      } else if (m.type === "theme") {
        if (m.theme !== root.dataset.theme) setTheme(m.theme);
      } else if (m.type === "black") {
        if (!!m.on !== black) setBlack(!!m.on);
      } else if (m.type === "steps") {
        if (!!m.manual !== manual) setManual(!!m.manual, true);
      } else if (m.type === "hello") {
        broadcast();
      }
    });
  }

  if (MODE === "embed") {
    addEventListener("message", (e) => {
      const m = e.data && e.data.tlEmbed;
      if (!m) return;
      if (m.theme && m.theme !== root.dataset.theme) setTheme(m.theme, true);
      if (typeof m.slide === "number") {
        const n = clamp(m.slide, 0, slides.length - 1);
        const s = m.full ? maxes[n] : clamp(m.step || 0, 0, maxes[n]);
        if (n !== cur || s !== step) show(n, s, m.full ? "instant" : howTo(n, s));
      }
    });
  }

  Object.assign(api, { show, next, prev, jump, setBlack, openOverview, closeOverview, printPrep, printDone, setManual });
  Object.defineProperty(api, "state", { get: () => ({ slide: cur + 1, step, max: maxes[cur], total: slides.length, mainCount }) });
  window.deck = api;

  const ready = () => {
    prime();
    const t = fromHash();
    const full = params.has("full");
    show(t.slide, full ? maxes[t.slide] : t.step, full ? "instant" : "enter");
    root.classList.add("ready");
  };
  const fonts = document.fonts && document.fonts.ready ? document.fonts.ready : Promise.resolve();
  fonts.then(ready, ready);
})();
