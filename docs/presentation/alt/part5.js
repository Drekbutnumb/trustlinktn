(() => {
  const root = document.documentElement;
  const RM = matchMedia("(prefers-reduced-motion: reduce)");
  const C = {};
  const names = ["bg", "bg2", "panel", "panel2", "line", "line2", "text", "muted", "faint", "red", "redt", "mint", "amber", "blue"];
  const readC = () => {
    const cs = getComputedStyle(root);
    names.forEach((k) => (C[k] = cs.getPropertyValue("--" + k).trim()));
  };
  readC();
  const rgba = (c, a) => {
    let h = c.replace("#", "");
    if (h.length === 3) h = [...h].map((q) => q + q).join("");
    const n = parseInt(h.slice(0, 6), 16);
    if (Number.isNaN(n)) return c;
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  };
  const fmt = (n, d = 0) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const ease = (p) => 1 - Math.pow(1 - p, 3);
  const inout = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
  const clamp = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const now = () => performance.now();
  const canvas = (cv, w, h) => {
    const d = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(w * d);
    cv.height = Math.round(h * d);
    cv.style.width = w + "px";
    cv.style.height = h + "px";
    const x = cv.getContext("2d");
    x.setTransform(d, 0, 0, d, 0, 0);
    return x;
  };
  const runner = (frame) => {
    let id = 0;
    let on = false;
    const tick = (t) => {
      if (!on) return;
      if (frame(t) === false) {
        on = false;
        return;
      }
      id = requestAnimationFrame(tick);
    };
    return {
      start() {
        if (!on) {
          on = true;
          id = requestAnimationFrame(tick);
        }
      },
      stop() {
        on = false;
        cancelAnimationFrame(id);
      },
    };
  };
  const counters = () => {
    const ids = new Map();
    return {
      to(el, from, to, dec = 0, dur = 1400) {
        cancelAnimationFrame(ids.get(el) || 0);
        if (RM.matches || dur <= 0) {
          el.textContent = fmt(to, dec);
          return;
        }
        const t0 = now();
        const f = (t) => {
          const p = clamp((t - t0) / dur);
          el.textContent = fmt(from + (to - from) * ease(p), dec);
          if (p < 1) ids.set(el, requestAnimationFrame(f));
        };
        ids.set(el, requestAnimationFrame(f));
      },
      stop() {
        ids.forEach((id) => cancelAnimationFrame(id));
        ids.clear();
      },
    };
  };

  const wall = (s) => {
    const cv = s.querySelector(".p5-wallbox canvas");
    const W = 1170;
    const H = 549;
    const COLS = 130;
    const P = 9;
    const Z = 7;
    const N = 7822;
    const SLOTS = COLS * 61;
    const x = canvas(cv, W, H);
    const ranges = [
      [784, "blue", 0.42],
      [3678, "blue", 1],
      [6381, "amber", 0.42],
      [6829, "amber", 1],
      [7790, "mint", 0.42],
      [7822, "mint", 1],
    ];
    const suite = new Uint8Array(N);
    let r = 0;
    for (let i = 0; i < N; i++) {
      while (i >= ranges[r][0]) r++;
      suite[i] = r;
    }
    const targets = [0, 3678, 6829, 7822, 7822];
    const K = 17 * COLS + 40;
    const kx = (K % COLS) * P;
    const ky = ((K / COLS) | 0) * P;
    const total = s.querySelector('[data-p5="total"]');
    const state = s.querySelector('[data-p5="state"]');
    const stateT = state.querySelector("span");
    const stateU = state.querySelector("use");
    let shown = 0;
    let from = 0;
    let to = 0;
    let t0 = 0;
    let dur = 1;
    let step = 0;
    let b = 0;
    let bFrom = 0;
    let bT = 0;
    const draw = (t) => {
      x.clearRect(0, 0, W, H);
      const lim = Math.min(N, Math.floor(shown));
      const dim = 1 - 0.72 * b;
      x.globalAlpha = 0.6;
      x.fillStyle = C.line;
      for (let i = lim; i < SLOTS; i++) x.fillRect((i % COLS) * P, ((i / COLS) | 0) * P, Z, Z);
      let cur = -1;
      for (let i = 0; i < lim; i++) {
        const g = suite[i];
        if (g !== cur) {
          cur = g;
          x.fillStyle = C[ranges[g][1]];
          x.globalAlpha = ranges[g][2] * dim;
        }
        x.fillRect((i % COLS) * P, ((i / COLS) | 0) * P, Z, Z);
      }
      if (t < t0 + dur && to > from) {
        x.fillStyle = C.text;
        const band = 240;
        for (let i = Math.max(0, lim - band); i < lim; i++) {
          x.globalAlpha = (1 - (lim - i) / band) * 0.85;
          x.fillRect((i % COLS) * P, ((i / COLS) | 0) * P, Z, Z);
        }
      }
      if (b > 0.01) {
        x.globalAlpha = b;
        x.fillStyle = C.red;
        x.fillRect(kx - 2, ky - 2, Z + 4, Z + 4);
        x.strokeStyle = C.red;
        x.lineWidth = 2;
        x.beginPath();
        x.moveTo(kx + Z / 2, ky + Z + 4);
        x.lineTo(kx + Z / 2, 215);
        x.stroke();
        const rings = RM.matches ? [0.35] : [0, 1 / 3, 2 / 3].map((j) => ((t / 1700) + j) % 1);
        rings.forEach((ph) => {
          x.globalAlpha = b * (1 - ph) * 0.9;
          x.beginPath();
          x.arc(kx + Z / 2, ky + Z / 2, 8 + ph * 80, 0, Math.PI * 2);
          x.stroke();
        });
      }
      x.globalAlpha = 1;
    };
    const frame = (t) => {
      const p = dur ? clamp((t - t0) / dur) : 1;
      shown = from + (to - from) * inout(p);
      const tb = step >= 4 ? 1 : 0;
      b = bFrom + (tb - bFrom) * ease(clamp((t - bT) / 600));
      total.textContent = fmt(Math.round(Math.min(shown, N)));
      draw(t);
      return p < 1 || Math.abs(b - tb) > 0.001 || step >= 4;
    };
    const loop = runner(frame);
    const setStep = (n) => {
      step = n;
      from = shown;
      to = targets[Math.min(n, 4)];
      t0 = now();
      dur = to > from ? 1900 : to < from ? 500 : 0;
      bFrom = b;
      bT = t0;
      state.classList.toggle("ok", n === 3);
      state.classList.toggle("bad", n >= 4);
      stateU.setAttribute("href", n >= 4 ? "#i-x" : "#i-check");
      stateT.textContent = n >= 4 ? "what if: 7,821 pass, 1 turns red" : n >= 3 ? "all passing · run of 20 Oct 2026" : "full run of 20 October 2026";
      if (RM.matches) {
        shown = to;
        b = n >= 4 ? 1 : 0;
        total.textContent = fmt(to);
        draw(now());
        return;
      }
      loop.start();
    };
    return {
      enter(n) {
        shown = 0;
        b = 0;
        draw(now());
        setStep(n);
      },
      step: setStep,
      leave() {
        loop.stop();
      },
      theme() {
        draw(now());
      },
    };
  };

  const pyr = (s) => {
    const cv = s.querySelector(".p5-pbox canvas");
    const W = 1100;
    const H = 580;
    const P = 6;
    const Z = 4.4;
    const R = 26;
    const x = canvas(cv, W, H);
    const out = s.querySelector('[data-p5="ptotal"]');
    const cnt = counters();
    const bands = [
      { y: 424, segs: [[784, "blue"], [2703, "amber"], [961, "mint"]] },
      { y: 246, segs: [[2894, "blue"]] },
      { y: 68, segs: [[448, "amber"], [32, "mint"]] },
    ];
    bands.forEach((bd) => {
      bd.n = bd.segs.reduce((a, q) => a + q[0], 0);
      bd.cols = Math.ceil(bd.n / R);
      bd.x0 = Math.round((W - bd.cols * P) / 2);
      bd.c = new Uint8Array(bd.n);
      let k = 0;
      bd.segs.forEach((q, qi) => {
        for (let j = 0; j < q[0]; j++) bd.c[k++] = qi;
      });
      bd.d = new Float32Array(bd.n);
      bd.h = new Float32Array(bd.n);
      for (let j = 0; j < bd.n; j++) {
        const col = (j / R) | 0;
        bd.d[j] = (col / bd.cols) * 650 + Math.random() * 280;
        bd.h[j] = 140 + Math.random() * 300;
      }
      bd.on = false;
      bd.t = -1e9;
    });
    let step = 0;
    let sweep = null;
    const FALL = 700;
    const draw = (t) => {
      x.clearRect(0, 0, W, H);
      let busy = false;
      const sy = sweep === null || RM.matches ? null : H - ((t - sweep) / 1500) * (H - 50);
      if (sy !== null && sy > 40) busy = true;
      bands.forEach((bd) => {
        const since = t - bd.t;
        const fade = bd.on ? 1 : clamp(1 - since / 350);
        if (fade <= 0) return;
        if (!bd.on && fade > 0) busy = true;
        if (bd.on && since < 650 + 280 + FALL) busy = true;
        x.globalAlpha = fade * 0.9;
        x.strokeStyle = C.line2;
        x.lineWidth = 2;
        x.setLineDash([4, 8]);
        x.beginPath();
        x.moveTo(0, bd.y + 78);
        x.lineTo(bd.x0 - 16, bd.y + 78);
        x.stroke();
        x.setLineDash([]);
        let cur = -1;
        for (let j = 0; j < bd.n; j++) {
          const col = (j / R) | 0;
          const row = j % R;
          const tx = bd.x0 + col * P;
          const ty = bd.y + (R - 1 - row) * P;
          let p = 1;
          if (bd.on && !RM.matches) p = clamp((since - bd.d[j]) / FALL);
          if (p <= 0) continue;
          const g = bd.c[j];
          if (g !== cur || p < 1) {
            cur = p < 1 ? -1 : g;
            x.fillStyle = C[bd.segs[g][1]];
            x.globalAlpha = fade * p;
          }
          const yy = ty - bd.h[j] * (1 - ease(p));
          x.fillRect(tx, yy, Z, Z);
          if (sy !== null) {
            const dd = Math.abs(ty - sy);
            if (dd < 26) {
              x.fillStyle = C.mint;
              x.globalAlpha = fade * (1 - dd / 26);
              x.fillRect(tx - 0.6, ty - 0.6, Z + 1.2, Z + 1.2);
              cur = -1;
            }
          }
        }
      });
      if (sy !== null && sy > 40) {
        x.globalAlpha = 0.9;
        x.strokeStyle = C.mint;
        x.lineWidth = 2;
        x.beginPath();
        x.moveTo(0, sy);
        x.lineTo(W, sy);
        x.stroke();
      }
      x.globalAlpha = 1;
      return busy;
    };
    const loop = runner((t) => draw(t));
    const setStep = (n) => {
      const t = now();
      bands.forEach((bd, i) => {
        const want = n >= i + 1;
        if (want !== bd.on) {
          bd.on = want;
          bd.t = RM.matches ? -1e9 : t;
        }
      });
      if (n >= 4 && step < 4) {
        sweep = t;
        cnt.to(out, 0, 7822, 0, 1600);
      }
      if (n < 4) sweep = null;
      step = n;
      if (RM.matches) draw(t);
      else loop.start();
    };
    return {
      enter(n) {
        step = 0;
        sweep = null;
        bands.forEach((bd) => {
          bd.on = false;
          bd.t = -1e9;
        });
        draw(now());
        setStep(n);
      },
      step: setStep,
      leave() {
        loop.stop();
        cnt.stop();
      },
      theme() {
        draw(now());
      },
    };
  };

  const load = (s) => {
    const box = s.querySelector(".p5-load");
    const cv = box.querySelector("canvas");
    const W = 1696;
    const H = 640;
    const X0 = 110;
    const X1 = 1000;
    const Y0 = 30;
    const Y1 = 560;
    const UMAX = 20000;
    const x = canvas(cv, W, H);
    const ux = (u) => X0 + (u / UMAX) * (X1 - X0);
    const uy = (u) => Y1 - (u / UMAX) * (Y1 - Y0);
    s.querySelectorAll(".p5-pin").forEach((p) => {
      const u = +p.dataset.u;
      p.style.left = ux(u) + "px";
      p.style.top = uy(u) + "px";
    });
    const users = s.querySelector('[data-p5="users"]');
    const rps = s.querySelector('[data-p5="rps"]');
    const p95 = s.querySelector('[data-p5="p95"]');
    const req = s.querySelector('[data-p5="req"]');
    const cnt = counters();
    const panel = s.querySelector(".p5-panel");
    const host = s.querySelector(".p5-host");
    let HX = 1160;
    let HY = 50;
    const goal = [0, 10140, 10140, 11760, 11760];
    let u = 0;
    let uFrom = 0;
    let uTo = 0;
    let ut0 = 0;
    let udur = 0;
    let step = 0;
    let acc = 0;
    let parts = [];
    let hit = 0;
    let last = 0;
    const draw = (t) => {
      x.clearRect(0, 0, W, H);
      x.font = "500 20px 'JetBrains Mono', monospace";
      x.lineWidth = 1;
      x.textBaseline = "middle";
      for (let v = 0; v <= UMAX; v += 5000) {
        const y = uy(v);
        x.globalAlpha = 1;
        x.strokeStyle = C.line;
        x.beginPath();
        x.moveTo(X0, y);
        x.lineTo(X1, y);
        x.stroke();
        x.fillStyle = C.faint;
        x.textAlign = "right";
        x.fillText(fmt(v), X0 - 14, y);
      }
      x.textAlign = "center";
      for (let m = 0; m <= 7; m++) {
        const xx = X0 + (m / 7) * (X1 - X0);
        x.fillStyle = C.faint;
        x.fillText(m === 7 ? "7 min" : String(m), xx, Y1 + 24);
      }
      x.textAlign = "left";
      x.fillStyle = C.muted;
      x.fillText("people", X0 + 10, Y0 - 12);
      x.strokeStyle = C.line2;
      x.lineWidth = 3;
      x.setLineDash([9, 11]);
      x.beginPath();
      x.moveTo(X0, Y1);
      x.lineTo(X1, Y0);
      x.stroke();
      x.setLineDash([]);
      if (u > 1) {
        const tx = ux(u);
        const ty = uy(u);
        const gr = x.createLinearGradient(0, ty, 0, Y1);
        gr.addColorStop(0, rgba(C.red, 0.26));
        gr.addColorStop(1, rgba(C.red, 0));
        x.fillStyle = gr;
        x.beginPath();
        x.moveTo(X0, Y1);
        x.lineTo(tx, ty);
        x.lineTo(tx, Y1);
        x.closePath();
        x.fill();
        x.strokeStyle = C.faint;
        x.lineWidth = 1.5;
        x.setLineDash([3, 6]);
        x.beginPath();
        x.moveTo(tx, ty);
        x.lineTo(tx, Y1);
        x.stroke();
        x.setLineDash([]);
        x.strokeStyle = C.red;
        x.lineWidth = 5;
        x.lineCap = "round";
        x.beginPath();
        x.moveTo(X0, Y1);
        x.lineTo(tx, ty);
        x.stroke();
        x.fillStyle = C.red;
        x.globalAlpha = 0.25;
        x.beginPath();
        x.arc(tx, ty, 16 + Math.sin(t / 220) * 3, 0, Math.PI * 2);
        x.fill();
        x.globalAlpha = 1;
        x.beginPath();
        x.arc(tx, ty, 8, 0, Math.PI * 2);
        x.fill();
      }
      const ok = step >= 4;
      parts.forEach((q) => {
        const p = clamp((t - q.t0) / q.d);
        const a = 1 - p;
        const bx = a * a * q.x0 + 2 * a * p * q.cx + p * p * HX;
        const by = a * a * q.y0 + 2 * a * p * q.cy + p * p * HY;
        x.globalAlpha = 0.25 + 0.65 * Math.sin(p * Math.PI);
        x.fillStyle = ok && p > 0.6 ? C.mint : C.redt;
        x.beginPath();
        x.arc(bx, by, q.r, 0, Math.PI * 2);
        x.fill();
      });
      if (hit > 0.02) {
        x.globalAlpha = hit * 0.5;
        x.strokeStyle = ok ? C.mint : C.red;
        x.lineWidth = 3;
        x.beginPath();
        x.arc(HX, HY, 34 + (1 - hit) * 18, 0, Math.PI * 2);
        x.stroke();
      }
      x.globalAlpha = 1;
    };
    const frame = (t) => {
      const dt = last ? Math.min(1500, t - last) : 16;
      last = t;
      const p = udur ? clamp((t - ut0) / udur) : 1;
      u = uFrom + (uTo - uFrom) * p;
      users.textContent = fmt(Math.round(Math.min(u, 10140)));
      acc += (u / UMAX) * 0.42 * dt;
      while (acc >= 1 && parts.length < 700) {
        acc -= 1;
        const x0 = ux(u);
        const y0 = uy(u);
        const d = 900 + Math.random() * 800;
        parts.push({ x0, y0, cx: (x0 + HX) / 2 + (Math.random() - 0.5) * 260, cy: Math.min(y0, HY) - 40 - Math.random() * 200, t0: t - Math.random() * Math.min(dt, d), d, r: 2 + Math.random() * 2 });
      }
      if (acc > 1) acc = 0;
      const before = parts.length;
      parts = parts.filter((q) => t - q.t0 < q.d);
      if (parts.length < before) hit = 1;
      hit *= 0.94;
      draw(t);
      return u > 1 || parts.length > 0 || p < 1;
    };
    const loop = runner(frame);
    const setStep = (n) => {
      const prev = step;
      step = n;
      uFrom = u;
      uTo = goal[Math.min(n, 4)];
      ut0 = now();
      const back = uTo < uFrom;
      udur = back ? 400 : Math.abs(uTo - uFrom) * (prev === 0 && n >= 1 && !back ? 0.42 : 0.6);
      box.classList.toggle("ok", n >= 4);
      if (n >= 2 && prev < 2) {
        cnt.to(rps, 0, 4997, 0, 1500);
        cnt.to(p95, 0, 93, 0, 1500);
      }
      if (n >= 4 && prev < 4) cnt.to(req, 0, 1868214, 0, 1800);
      if (n < 1) users.textContent = "0";
      if (RM.matches) {
        u = uTo;
        users.textContent = fmt(Math.round(Math.min(u, 10140)));
        parts = [];
        draw(now());
        return;
      }
      loop.start();
    };
    return {
      enter(n) {
        HX = panel.offsetLeft + host.offsetLeft + 18 + 23;
        HY = panel.offsetTop + host.offsetTop + host.offsetHeight / 2;
        u = 0;
        step = 0;
        parts = [];
        last = 0;
        rps.textContent = "0";
        p95.textContent = "0";
        req.textContent = "0";
        draw(now());
        setStep(n);
      },
      step: setStep,
      leave() {
        loop.stop();
        cnt.stop();
      },
      theme() {
        draw(now());
      },
    };
  };

  const rig = (s) => {
    const cnt = counters();
    const P = (a, r) => {
      const q = (a * Math.PI) / 180;
      return [(200 + r * Math.sin(q)).toFixed(2), (200 - r * Math.cos(q)).toFixed(2)];
    };
    const arc = (a, b, r) => {
      const p0 = P(a, r);
      const p1 = P(b, r);
      return `M${p0[0]} ${p0[1]}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${p1[0]} ${p1[1]}`;
    };
    const gauges = [...s.querySelectorAll(".p5-g")].map((g, gi) => {
      const max = +g.dataset.max;
      const val = +g.dataset.val;
      const dec = +g.dataset.dec;
      const step = 270 / max;
      const gap = Math.min(2.4, step * 0.22);
      const segs = Array.from({ length: max }, (_, i) => arc(-135 + i * step + gap / 2, -135 + (i + 1) * step - gap / 2, 160));
      const id = `p5-mk-${gi}`;
      const e0 = P(-135, 160);
      const e1 = P(135, 160);
      g.querySelector("svg").innerHTML =
        `<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="0" y="0" width="400" height="360">${segs.map((d) => `<path d="${d}" fill="none" stroke="white" stroke-width="30"/>`).join("")}</mask></defs>` +
        segs.map((d) => `<path class="p5-seg" d="${d}"/>`).join("") +
        `<path class="p5-arc" pathLength="100" d="${arc(-135, 135, 160)}" mask="url(#${id})"/>` +
        `<g class="p5-tip"><circle cx="200" cy="40" r="11"/></g>` +
        `<text class="p5-gt" x="${e0[0]}" y="${+e0[1] + 44}" text-anchor="middle">0</text><text class="p5-gt" x="${e1[0]}" y="${+e1[1] + 44}" text-anchor="middle">${max}</text>`;
      return { g, max, val, dec, arc: g.querySelector(".p5-arc"), tip: g.querySelector(".p5-tip"), num: g.querySelector(".p5-gv b"), on: false };
    });
    const setGauge = (q, on, instant) => {
      if (instant) q.g.classList.add("p5-now");
      const pct = on ? q.val / q.max : 0;
      q.arc.style.strokeDashoffset = String(100 - pct * 100);
      q.tip.style.transform = `rotate(${-135 + 270 * pct}deg)`;
      if (on !== q.on || instant) cnt.to(q.num, on ? 0 : q.val, on ? q.val : 0, q.dec, instant ? 0 : 1900);
      q.on = on;
      if (instant) {
        void q.g.offsetWidth;
        q.g.classList.remove("p5-now");
      }
    };
    const digits = "1868214";
    const wheelsBox = s.querySelector('[data-p5="odo"]');
    const strip = Array.from({ length: 50 }, (_, i) => `<span>${i % 10}</span>`).join("");
    wheelsBox.innerHTML = [...digits]
      .map((_, i) => `${i === 1 || i === 4 ? '<span class="p5-cm">,</span>' : ""}<div class="p5-w"><div class="p5-st" style="--k:${i}">${strip}</div></div>`)
      .join("");
    const strips = [...wheelsBox.querySelectorAll(".p5-st")];
    const setOdo = (on, instant) => {
      strips.forEach((st, i) => {
        if (instant) st.style.transition = "none";
        const spins = on ? Math.min(4, Math.round((i * 4) / 6)) : 0;
        const d = on ? +digits[i] : 0;
        st.style.transform = `translateY(${-(spins * 10 + d) * 1.1}em)`;
        if (instant) {
          void st.offsetWidth;
          st.style.transition = "";
        }
      });
    };
    const rps = s.querySelector('[data-p5="rps"]');
    const p95 = s.querySelector('[data-p5="p95"]');
    let step = 0;
    let want = 0;
    let pend = 0;
    const apply = (n, instant) => {
      const prev = step;
      step = n;
      gauges.forEach((q) => setGauge(q, n >= 1, instant));
      if (n >= 2 && (prev < 2 || instant)) {
        cnt.to(rps, 0, 4997, 0, instant ? 0 : 1500);
        cnt.to(p95, 0, 93, 0, instant ? 0 : 1500);
      }
      if (n < 2) {
        rps.textContent = "0";
        p95.textContent = "0";
      }
      setOdo(n >= 3, instant);
    };
    return {
      enter(n) {
        step = 0;
        gauges.forEach((q) => {
          q.on = true;
          setGauge(q, false, true);
        });
        setOdo(false, true);
        rps.textContent = "0";
        p95.textContent = "0";
        want = n;
        cancelAnimationFrame(pend);
        pend = requestAnimationFrame(() => {
          pend = 0;
          apply(want, RM.matches);
        });
      },
      step(n) {
        want = n;
        if (!pend) apply(n, RM.matches);
      },
      leave() {
        cancelAnimationFrame(pend);
        pend = 0;
        cnt.stop();
      },
    };
  };

  const kinds = { wall, pyr, load, rig };
  const live = [];
  document.querySelectorAll("section.alt-p5").forEach((s) => {
    const make = kinds[s.dataset.alt];
    if (!make) return;
    const c = make(s);
    let act = false;
    let cur = -1;
    const check = () => {
      const a = s.classList.contains("active");
      const n = +(s.dataset.cur || 0);
      if (a && !act) {
        act = true;
        cur = n;
        c.enter(n);
      } else if (!a && act) {
        act = false;
        c.leave();
      } else if (a && n !== cur) {
        cur = n;
        c.step(n);
      }
    };
    new MutationObserver(check).observe(s, { attributes: true, attributeFilter: ["class", "data-cur"] });
    live.push(() => act && c.theme && c.theme());
    check();
  });
  new MutationObserver(() => {
    readC();
    live.forEach((f) => f());
  }).observe(root, { attributes: true, attributeFilter: ["class"] });
})();
