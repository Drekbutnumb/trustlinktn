(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const NS = "http://www.w3.org/2000/svg";
  const ease = (t) => 1 - Math.pow(1 - t, 3);
  const inout = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const cssv = (el, v) => getComputedStyle(el).getPropertyValue(v).trim();

  const field = (s) => {
    const cv = s.querySelector(".p6-cv");
    if (!cv) return null;
    const k = Math.min(2, window.devicePixelRatio || 1);
    cv.width = 1920 * k;
    cv.height = 1080 * k;
    const ctx = cv.getContext("2d");
    let list = [];
    let raf = 0;
    const box = (el) => {
      const c = cv.getBoundingClientRect();
      const r = el.getBoundingClientRect();
      const f = 1920 / c.width;
      return { x: (r.left - c.left) * f, y: (r.top - c.top) * f, w: r.width * f, h: r.height * f };
    };
    const textPoints = (el, step) => {
      const b = box(el);
      const cs = getComputedStyle(el);
      const w = Math.ceil(b.w) + 4;
      const h = Math.ceil(b.h) + 4;
      const off = document.createElement("canvas");
      off.width = w;
      off.height = h;
      const g = off.getContext("2d", { willReadFrequently: true });
      g.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
      if ("letterSpacing" in g) g.letterSpacing = cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing;
      g.textBaseline = "middle";
      g.fillStyle = "#000";
      g.fillText(el.textContent.trim(), 0, h / 2);
      const d = g.getImageData(0, 0, w, h).data;
      const pts = [];
      for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) if (d[(y * w + x) * 4 + 3] > 120) pts.push([b.x + x, b.y + y]);
      return pts;
    };
    const frame = (t) => {
      ctx.setTransform(k, 0, 0, k, 0, 0);
      ctx.clearRect(0, 0, 1920, 1080);
      const cols = { red: cssv(s, "--red"), redt: cssv(s, "--redt"), mint: cssv(s, "--mint"), text: cssv(s, "--text") };
      let alive = 0;
      for (const p of list) {
        const u = (t - p.t0 - p.delay) / p.dur;
        if (u < 0) {
          alive++;
          continue;
        }
        if (u > 1 + p.hold) continue;
        alive++;
        const at = (q) => {
          const e = inout(Math.min(1, Math.max(0, q)));
          const a = 1 - e;
          return [a * a * p.x0 + 2 * a * e * p.cx + e * e * p.x1, a * a * p.y0 + 2 * a * e * p.cy + e * e * p.y1];
        };
        const [x, y] = at(u);
        const [px, py] = at(u - 0.022);
        const fade = u > 1 ? 1 - (u - 1) / p.hold : 1;
        ctx.globalAlpha = Math.max(0, fade) * (u < 1 ? 0.95 : 0.85);
        ctx.strokeStyle = cols[u < 0.75 ? p.c1 : p.c2];
        ctx.lineWidth = p.size;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(x + 0.01, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      if (alive) raf = requestAnimationFrame(frame);
      else {
        list = [];
        raf = 0;
        ctx.clearRect(0, 0, 1920, 1080);
      }
    };
    return {
      box,
      textPoints,
      burst(ps) {
        if (reduce) return;
        const now = performance.now();
        ps.forEach((p) => list.push({ size: 2.4, hold: 0.35, c1: "red", c2: "mint", ...p, t0: now }));
        if (!raf) raf = requestAnimationFrame(frame);
      },
      stop() {
        cancelAnimationFrame(raf);
        raf = 0;
        list = [];
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, cv.width, cv.height);
      },
    };
  };

  const flyMark = (s, c, p) => {
    s.querySelectorAll(".p6-fly").forEach((el) => el.classList.remove("p6-fly"));
    if (c === p + 1 && !reduce) s.querySelectorAll(`[data-step="${c}"]`).forEach((el) => el.classList.add("p6-fly"));
  };

  const ba = (s) => {
    const fx = field(s);
    const rows = [...s.querySelectorAll(".p6-row")];
    return {
      enter() {},
      step(c, p) {
        flyMark(s, c, p);
        if (c !== p + 1 || reduce) return;
        const row = rows[c - 1];
        if (!row) return;
        const src = fx.textPoints(row.querySelector(".p6-bef .t"), 3);
        let dst = fx.textPoints(row.querySelector(".p6-aft .t"), 3);
        if (!src.length || !dst.length) return;
        if (dst.length > 1100) dst = dst.filter((_, i) => i % Math.ceil(dst.length / 1100) === 0);
        const x0m = Math.min(...src.map((q) => q[0]));
        const ps = dst.map(([x1, y1], i) => {
          const [x0, y0] = src[(i * 7919) % src.length];
          const lift = (Math.random() - 0.5) * 220;
          return { x0, y0, x1, y1, cx: (x0 + x1) / 2 + (Math.random() - 0.5) * 120, cy: (y0 + y1) / 2 + lift, delay: 250 + (x0 - x0m) * 0.9 + Math.random() * 120, dur: 820 + Math.random() * 260 };
        });
        fx.burst(ps);
      },
      leave() {
        fx.stop();
        flyMark(s, 0, 0);
      },
    };
  };

  const seal = (s) => {
    s.querySelectorAll(".p6-tk").forEach((g) => {
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * Math.PI * 2;
        const r0 = i % 5 ? 108 : 104;
        const l = document.createElementNS(NS, "line");
        l.setAttribute("x1", 120 + Math.cos(a) * r0);
        l.setAttribute("y1", 120 + Math.sin(a) * r0);
        l.setAttribute("x2", 120 + Math.cos(a) * 116);
        l.setAttribute("y2", 120 + Math.sin(a) * 116);
        g.appendChild(l);
      }
    });
    const bar = s.querySelector(".p6-bar i");
    const cnt = s.querySelector(".p6-cnt");
    const show = (c) => {
      const n = Math.min(3, c);
      bar.style.width = `${(n / 3) * 100}%`;
      cnt.textContent = `${n} / 3`;
    };
    return {
      enter(c) {
        flyMark(s, 0, 0);
        show(c);
      },
      step(c, p) {
        flyMark(s, c, p);
        show(c);
      },
      leave() {
        flyMark(s, 0, 0);
      },
    };
  };

  const road = (s) => {
    const path = s.querySelector(".p6-road0");
    const prog = s.querySelector(".p6-prog");
    const trav = s.querySelector(".p6-trav");
    const nodes = s.querySelector(".p6-nodes");
    const leads = s.querySelector(".p6-leads");
    const cards = [...s.querySelectorAll(".p6-cards > div")];
    const L = path.getTotalLength();
    const atX = (x) => {
      let lo = 0;
      let hi = L;
      for (let i = 0; i < 30; i++) {
        const mid = (lo + hi) / 2;
        if (path.getPointAtLength(mid).x < x) lo = mid;
        else hi = mid;
      }
      return lo / L;
    };
    let stops = [];
    let built = false;
    const build = () => {
      if (built) return;
      built = true;
      stops = cards.map((c, i) => {
        const x = c.offsetLeft + c.offsetWidth / 2;
        const fr = i ? atX(x) : 0;
        const pt = path.getPointAtLength(fr * L);
        const ln = document.createElementNS(NS, "line");
        ln.setAttribute("class", `p6-lead${i ? "" : " p6-l0"}`);
        ln.setAttribute("data-step", String(i + 1));
        ln.setAttribute("x1", pt.x);
        ln.setAttribute("x2", pt.x);
        ln.setAttribute("y1", c.offsetTop + c.offsetHeight + 10);
        ln.setAttribute("y2", pt.y - 28);
        leads.appendChild(ln);
        const g = document.createElementNS(NS, "g");
        g.setAttribute("class", `p6-node${i ? "" : " p6-st"}`);
        g.setAttribute("data-step", String(i + 1));
        g.setAttribute("transform", `translate(${pt.x} ${pt.y})`);
        const c0 = document.createElementNS(NS, "circle");
        c0.setAttribute("r", i ? "22" : "26");
        g.appendChild(c0);
        nodes.appendChild(g);
        return fr;
      });
    };
    prog.style.strokeDasharray = `${L} ${L}`;
    let pos = 0;
    let raf = 0;
    const put = (fr) => {
      pos = fr;
      const pt = path.getPointAtLength(fr * L);
      trav.setAttribute("transform", `translate(${pt.x} ${pt.y})`);
      prog.style.strokeDashoffset = `${L - fr * L}`;
    };
    const target = (c) => (c <= 1 || !stops.length ? 0 : stops[Math.min(stops.length - 1, c - 1)]);
    const sync = (c) => {
      s.querySelectorAll(".p6-node, .p6-lead").forEach((g) => g.classList.toggle("on", c >= +g.dataset.step));
      trav.classList.toggle("on", c >= 1);
    };
    const glide = (to) => {
      cancelAnimationFrame(raf);
      if (reduce) return put(to);
      const from = pos;
      const t0 = performance.now();
      const dur = 900 + Math.abs(to - from) * 1600;
      const tick = (t) => {
        const u = Math.min(1, (t - t0) / dur);
        put(from + (to - from) * inout(u));
        if (u < 1) raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    };
    put(0);
    return {
      enter(c) {
        build();
        sync(c);
        cancelAnimationFrame(raf);
        put(target(c));
      },
      step(c, p) {
        build();
        sync(c);
        if (c === p + 1) glide(target(c));
        else {
          cancelAnimationFrame(raf);
          put(target(c));
        }
      },
      leave() {
        cancelAnimationFrame(raf);
      },
    };
  };

  const end = (s) => {
    const fx = field(s);
    const tiles = [...s.querySelectorAll(".p6-n")];
    return {
      enter() {
        flyMark(s, 0, 0);
      },
      step(c, p) {
        flyMark(s, c, p);
        if (c !== 1 || p !== 0 || reduce) return;
        const svg = s.querySelector(".p6-mark svg");
        const mb = fx.box(svg);
        const sc = mb.w / 264;
        const cy = mb.y + 80 * sc;
        const centers = [mb.x + 80 * sc, mb.x + 184 * sc];
        const ps = [];
        tiles.forEach((t, ti) => {
          const b = fx.box(t);
          for (let i = 0; i < 95; i++) {
            const ring = (i + ti) % 2;
            const a = Math.random() * Math.PI * 2;
            const r = (68 + (Math.random() - 0.5) * 22) * sc;
            const x1 = centers[ring] + Math.cos(a) * r;
            const y1 = cy + Math.sin(a) * r;
            const x0 = b.x + Math.random() * b.w;
            const y0 = b.y + Math.random() * b.h;
            ps.push({ x0, y0, x1, y1, cx: (x0 + x1) / 2 + (Math.random() - 0.5) * 300, cy: (y0 + y1) / 2 + (Math.random() - 0.5) * 300, delay: Math.random() * 380, dur: 900 + Math.random() * 380, c1: ring ? "text" : "red", c2: ring ? "text" : "red", hold: 0.45, size: 3 });
          }
        });
        fx.burst(ps);
      },
      leave() {
        fx.stop();
        flyMark(s, 0, 0);
      },
    };
  };

  const kinds = { ba, seal, road, end };
  document.querySelectorAll("section.alt-p6").forEach((s) => {
    const make = kinds[s.dataset.alt];
    if (!make) return;
    const h = make(s);
    let active = false;
    let cur = 0;
    const check = () => {
      const a = s.classList.contains("active");
      const c = +(s.dataset.cur || 0);
      if (a && !active) {
        active = true;
        cur = c;
        h.enter(c);
      } else if (!a && active) {
        active = false;
        h.leave();
      } else if (a && c !== cur) {
        const p = cur;
        cur = c;
        h.step(c, p);
      }
    };
    new MutationObserver(check).observe(s, { attributes: true, attributeFilter: ["class", "data-cur"] });
    check();
  });
})();
