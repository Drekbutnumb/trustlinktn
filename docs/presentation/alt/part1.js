(() => {
  const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (q, r) => r.querySelector(q);
  const $$ = (q, r) => [...r.querySelectorAll(q)];
  const now = () => performance.now();
  const frame = (fn) => {
    let done = false;
    const go = () => {
      if (done) return;
      done = true;
      fn(now());
    };
    requestAnimationFrame(go);
    setTimeout(go, 60);
  };
  const inOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const out = (t) => 1 - Math.pow(1 - t, 3);
  const back = (t) => 1 + 2.2 * Math.pow(t - 1, 3) + 1.2 * Math.pow(t - 1, 2);
  const vars = (el) => {
    const cs = getComputedStyle(el);
    const g = (n) => cs.getPropertyValue(n).trim();
    return { text: g("--text"), muted: g("--muted"), faint: g("--faint"), red: g("--red"), redt: g("--redt"), line: g("--line2"), panel: g("--panel") };
  };
  const looper = () => {
    let gen = 0;
    return {
      run(fn) {
        const my = ++gen;
        const tick = (t) => {
          if (my !== gen) return;
          if (fn(t) !== false) frame(tick);
        };
        frame(tick);
      },
      stop() {
        gen += 1;
      },
    };
  };

  const journey = (s) => {
    const road = $(".jr-road", s);
    const mk = $(".jr-mk", s);
    const cash = $(".jr-n", s);
    const L = road.getTotalLength();
    const at = [160, 500, 840, 1180].map((x) => {
      let best = 0;
      let gap = 1e9;
      for (let l = 0; l <= L; l += 2) {
        const e = Math.abs(road.getPointAtLength(l).x - x);
        if (e < gap) {
          gap = e;
          best = l;
        }
      }
      return best;
    });
    const tg = [at[0], at[1], at[2], at[3], at[3]];
    road.style.strokeDasharray = `${L} ${L}`;
    let prog = 0;
    let money = 0;
    const lp = looper();
    const lc = looper();
    const paint = () => {
      road.style.strokeDashoffset = L - prog;
      const p = road.getPointAtLength(Math.max(0, Math.min(L, prog)));
      mk.setAttribute("transform", `translate(${p.x} ${p.y})`);
    };
    const setCash = (v) => {
      money = v;
      cash.textContent = Math.round(v);
    };
    const cashTo = (to) => {
      if (RM) return setCash(to);
      const from = money;
      const t0 = now();
      lc.run((t) => {
        const k = Math.min(1, (t - t0) / 900);
        setCash(from + (to - from) * out(k));
        return k < 1;
      });
    };
    const go = (c, fresh) => {
      const to = tg[Math.min(c, 4)];
      const want = c >= 3 ? 65 : 0;
      if (fresh) prog = 0;
      if (want === 0) {
        lc.stop();
        setCash(0);
      }
      if (RM) {
        prog = to;
        paint();
        setCash(want);
        return;
      }
      const from = prog;
      const dur = Math.min(2400, 500 + Math.abs(to - from) * 2.2);
      const t0 = now();
      lp.run((t) => {
        const k = Math.min(1, (t - t0) / dur);
        prog = from + (to - from) * inOut(k);
        paint();
        if (k < 1) return true;
        if (want !== Math.round(money)) cashTo(want);
        return false;
      });
    };
    paint();
    return {
      start: (c) => go(c, true),
      step: (c) => go(c, false),
      stop: () => {
        lp.stop();
        lc.stop();
      },
    };
  };

  const rename = (s) => {
    const box = $(".rn", s);
    const cv = $(".rn-cv", s);
    const ctx = cv.getContext("2d");
    const hd = $(".rn-handle", s);
    const srcs = $$(".rn-src", s);
    const sx = 1100;
    const sy = 150;
    $(".rn-ln", s).innerHTML = srcs
      .map((el) => {
        const x = el.offsetLeft + el.offsetWidth;
        const y = el.offsetTop + el.offsetHeight / 2;
        const mx = (x + sx) / 2;
        return `<path d="M${x} ${y} C${mx} ${y} ${mx} ${sy} ${sx} ${sy}"/>`;
      })
      .join("");
    let parts = [];
    let gone = false;
    const lp = looper();
    const ls = looper();
    const clear = () => ctx.clearRect(0, 0, cv.width, cv.height);
    const sample = () => {
      const c = vars(s);
      const pal = [c.text, c.muted, c.muted, c.faint, c.line, c.redt];
      parts = [];
      srcs.forEach((el) => {
        const x0 = el.offsetLeft;
        const y0 = el.offsetTop;
        const w = el.offsetWidth;
        const h = el.offsetHeight;
        const n = Math.round((w * h) / 110);
        for (let i = 0; i < n; i += 1) {
          const x = x0 + Math.random() * w;
          const y = y0 + Math.random() * h;
          parts.push({ x, y, vx: -0.4 + Math.random() * 1.8, vy: -0.3 - Math.random() * 1.6, r: 1 + Math.random() * 2.2, c: pal[(Math.random() * pal.length) | 0], d: ((x - x0) / w) * 420 + Math.random() * 220, life: 1100 + Math.random() * 1000 });
        }
      });
    };
    const burst = () => {
      if (RM) return;
      sample();
      const t0 = now();
      lp.run((t) => {
        const e = t - t0;
        clear();
        let alive = 0;
        for (const p of parts) {
          const a = e - p.d;
          if (a < 0) {
            alive += 1;
            continue;
          }
          const k = a / p.life;
          if (k >= 1) continue;
          alive += 1;
          const f = a / 16;
          ctx.globalAlpha = (1 - k) * 0.9;
          ctx.fillStyle = p.c;
          ctx.fillRect(p.x + p.vx * f + Math.sin((p.y + f * 3) / 40) * 10 * k, p.y + p.vy * f - 0.004 * f * f, p.r, p.r);
        }
        ctx.globalAlpha = 1;
        if (!alive) clear();
        return alive > 0;
      });
    };
    const scramble = (to) => {
      if (RM) {
        hd.textContent = to;
        return;
      }
      const chars = "abcdefghijklmnopqrstuvwxyz._0123456789";
      const t0 = now();
      ls.run((t) => {
        const k = Math.min(1, (t - t0) / 1000);
        const fixed = Math.floor(k * to.length);
        let o = "";
        for (let i = 0; i < to.length; i += 1) o += i < fixed ? to[i] : chars[(Math.random() * chars.length) | 0];
        hd.textContent = k >= 1 ? to : o;
        return k < 1;
      });
    };
    const show = (c, anim) => {
      const want = c >= 3;
      if (want === gone) return;
      gone = want;
      box.classList.toggle("gone", want);
      if (want) {
        if (anim) {
          burst();
          scramble(hd.dataset.b);
        } else hd.textContent = hd.dataset.b;
      } else {
        lp.stop();
        ls.stop();
        clear();
        hd.textContent = hd.dataset.a;
      }
    };
    return {
      start: (c) => {
        lp.stop();
        ls.stop();
        clear();
        gone = !(c >= 3);
        show(c, false);
      },
      step: (c) => show(c, true),
      stop: () => {
        lp.stop();
        ls.stop();
        clear();
        hd.textContent = gone ? hd.dataset.b : hd.dataset.a;
      },
    };
  };

  const radar = (s) => {
    const poly = $(".rd-poly", s);
    const vx = $$(".rd-vx circle", s);
    const axes = $$(".rd-ax", s);
    const heads = $$(".rd-mx .h", s);
    const nm = $(".rd-name", s);
    const sc = $(".rd-sc", s);
    const box = $(".rd-now", s);
    $$(".rd-mx i", s).forEach((i) => {
      const id = i.classList.contains("y") ? "i-check" : i.classList.contains("p") ? "i-half" : "i-x";
      i.innerHTML = `<svg class="ic"><use href="#${id}"/></svg>`;
    });
    const V = [[0, 0, 0, 0], [0, 0.5, 0, 0], [0, 0, 1, 0], [0, 0.5, 1, 0], [0, 0, 0, 0], [1, 1, 1, 1]];
    const N = ["four questions", "Facebook groups", "Platform reports", "Review sites", "Sellers’ lists", "TrustLinkTN"];
    const S = ["", "½", "1", "1½", "0", "4 / 4"];
    const R = 220;
    const dir = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    let cur = [0, 0, 0, 0];
    let tid = 0;
    const lp = looper();
    const paint = (v) => {
      const pts = v.map((a, i) => [+(dir[i][0] * a * R).toFixed(1), +(dir[i][1] * a * R).toFixed(1)]);
      poly.setAttribute("d", `M${pts.map((p) => p.join(" ")).join(" L")} Z`);
      vx.forEach((c, i) => {
        c.setAttribute("cx", pts[i][0]);
        c.setAttribute("cy", pts[i][1]);
      });
    };
    const label = (c) => {
      axes.forEach((a) => a.classList.toggle("hot", V[c][+a.dataset.ax] > 0));
      heads.forEach((h) => h.classList.toggle("cur", +h.dataset.c === c));
      clearTimeout(tid);
      const put = () => {
        nm.textContent = N[c];
        sc.textContent = S[c];
        box.classList.remove("swap");
      };
      if (RM) return put();
      box.classList.add("swap");
      tid = setTimeout(put, 260);
    };
    const go = (c) => {
      c = Math.min(c, 5);
      label(c);
      const to = V[c];
      const from = cur.slice();
      if (RM) {
        cur = to.slice();
        paint(cur);
        return;
      }
      const t0 = now();
      lp.run((t) => {
        const k = Math.min(1, (t - t0) / 900);
        const e = back(k);
        cur = from.map((f, i) => Math.max(0, f + (to[i] - f) * e));
        paint(cur);
        return k < 1;
      });
    };
    paint(cur);
    return {
      start: (c) => {
        cur = [0, 0, 0, 0];
        paint(cur);
        go(c);
      },
      step: go,
      stop: () => {
        lp.stop();
        clearTimeout(tid);
      },
    };
  };

  const rope = (s) => {
    const cv = $(".rp-cv", s);
    const ctx = cv.getContext("2d");
    const nb = $(".rp-nd.b", s);
    const ns = $(".rp-nd.s", s);
    const W = cv.width;
    const H = cv.height;
    const Y = 200;
    const BX = 330;
    const SX = 1366;
    const OFF = 66;
    const PULL = 110;
    const n = 26;
    const mid = 12;
    let ax = BX;
    let bx = SX;
    let ta = BX;
    let tb = SX;
    let pts = [];
    let sparks = [];
    let rest = 0;
    let c = 0;
    let col = null;
    let key = "";
    const lp = looper();
    const init = () => {
      const L = SX - OFF - (BX + OFF);
      rest = (L * 1.06) / (n - 1);
      pts = Array.from({ length: n }, (_, i) => {
        const x = BX + OFF + (L * i) / (n - 1);
        return { x, y: Y, px: x, py: Y };
      });
      ax = BX;
      bx = SX;
      sparks = [];
    };
    const targets = () => {
      ta = c >= 1 ? BX - PULL : BX;
      tb = c >= 2 ? SX + PULL : SX;
    };
    const sim = () => {
      ax += (ta - ax) * 0.06;
      bx += (tb - bx) * 0.06;
      for (const p of pts) {
        const vx = (p.x - p.px) * 0.985;
        const vy = (p.y - p.py) * 0.985;
        p.px = p.x;
        p.py = p.y;
        p.x += vx;
        p.y += vy + 0.45;
      }
      for (let it = 0; it < 14; it += 1) {
        pts[0].x = ax + OFF;
        pts[0].y = Y;
        pts[n - 1].x = bx - OFF;
        pts[n - 1].y = Y;
        for (let j = 0; j < n - 1; j += 1) {
          const i = it % 2 ? n - 2 - j : j;
          const a = pts[i];
          const b = pts[i + 1];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy) || 1;
          const k = (d - rest) / d;
          const wa = i === 0 ? 0 : 1;
          const wb = i + 1 === n - 1 ? 0 : 1;
          const sum = wa + wb;
          if (!sum) continue;
          a.x += (dx * k * wa) / sum;
          a.y += (dy * k * wa) / sum;
          b.x -= (dx * k * wb) / sum;
          b.y -= (dy * k * wb) / sum;
        }
      }
    };
    const shape = (d, i, gap) => {
      ctx.beginPath();
      if (i % 2 === 0) ctx.ellipse(0, 0, d * 0.64, 11, 0, gap, Math.PI * 2 - gap);
      else {
        ctx.moveTo(-d * 0.6, 0);
        ctx.lineTo(d * 0.6, 0);
      }
      ctx.stroke();
    };
    const draw = (t) => {
      const k = document.documentElement.className;
      if (k !== key || !col) {
        col = vars(s);
        key = k;
      }
      nb.style.transform = `translateX(${ax.toFixed(1)}px)`;
      ns.style.transform = `translateX(${bx.toFixed(1)}px)`;
      ctx.clearRect(0, 0, W, H);
      ctx.lineCap = "round";
      const T = Math.max(0, Math.min(1, ((bx - ax - 2 * OFF) / (rest * (n - 1)) - 0.95) * 14));
      for (let i = 0; i < n - 1; i += 1) {
        const a = pts[i];
        const b = pts[i + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const st = T * (c === 1 ? 1 - (0.75 * i) / (n - 2) : 1);
        const weak = c >= 2 && i === mid;
        ctx.save();
        ctx.translate((a.x + b.x) / 2, (a.y + b.y) / 2);
        ctx.rotate(Math.atan2(dy, dx));
        ctx.lineWidth = i % 2 ? 6 : 5;
        ctx.strokeStyle = col.muted;
        ctx.globalAlpha = weak ? 0.25 : 1;
        shape(d, i, 0);
        if (st > 0 || weak) {
          ctx.globalAlpha = weak ? 0.75 + 0.25 * Math.sin(t / 110) : st;
          ctx.strokeStyle = col.red;
          if (weak) {
            ctx.lineWidth = 7;
            ctx.shadowColor = col.red;
            ctx.shadowBlur = 22;
          }
          shape(d, i, weak ? 0.5 + 0.12 * Math.sin(t / 90) : 0);
        }
        ctx.restore();
      }
      if (c >= 2 && !RM) {
        const m = pts[mid];
        const q = pts[mid + 1];
        if (Math.random() < 0.35) sparks.push({ x: (m.x + q.x) / 2, y: (m.y + q.y) / 2 - 8, vx: (Math.random() - 0.5) * 3, vy: -1 - Math.random() * 2.4, l: 1 });
      }
      ctx.fillStyle = col.red;
      sparks = sparks.filter((p) => p.l > 0);
      for (const p of sparks) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.12;
        p.l -= 0.03;
        ctx.globalAlpha = Math.max(0, p.l);
        ctx.fillRect(p.x, p.y, 3, 3);
      }
      ctx.globalAlpha = 1;
    };
    const settle = () => {
      ax = ta;
      bx = tb;
      for (let i = 0; i < 600; i += 1) sim();
      draw(0);
    };
    return {
      start: (k) => {
        c = k;
        init();
        targets();
        if (RM) return settle();
        for (let i = 0; i < 160; i += 1) sim();
        lp.run((t) => {
          sim();
          draw(t);
          return true;
        });
      },
      step: (k) => {
        c = k;
        targets();
        if (RM) settle();
      },
      stop: () => lp.stop(),
    };
  };

  const scenes = { journey, rename, radar, rope };
  $$("section.alt-p1[data-alt]", document).forEach((s) => {
    const make = scenes[s.dataset.alt];
    if (!make) return;
    let sc = null;
    let on = false;
    let cur = -1;
    const check = () => {
      const act = s.classList.contains("active");
      const c = +(s.dataset.cur || 0);
      if (act && !on) {
        sc = sc || make(s);
        on = true;
        cur = c;
        sc.start(c);
      } else if (!act && on) {
        on = false;
        cur = -1;
        sc.stop();
      } else if (act && c !== cur) {
        cur = c;
        sc.step(c);
      }
    };
    new MutationObserver(check).observe(s, { attributes: true, attributeFilter: ["class", "data-cur"] });
    check();
  });
})();
