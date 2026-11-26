(() => {
  const RM = matchMedia("(prefers-reduced-motion: reduce)");
  const root = document.documentElement;
  const NS = "http://www.w3.org/2000/svg";
  let palCache = null;
  new MutationObserver(() => (palCache = null)).observe(root, { attributes: true, attributeFilter: ["class"] });
  const pal = () => {
    if (palCache) return palCache;
    const cs = getComputedStyle(root);
    const g = (n) => cs.getPropertyValue(n).trim();
    palCache = { red: g("--red"), redt: g("--redt"), amber: g("--amber"), blue: g("--blue"), mint: g("--mint"), text: g("--text"), muted: g("--muted"), faint: g("--faint"), line: g("--line"), line2: g("--line2"), panel: g("--panel"), bg: g("--bg"), admin: g("--c-admin"), fs: g("--fs"), fm: g("--fm") };
    return palCache;
  };
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const prog = (T, a, d) => clamp((T - a) / d);
  const ease = (p) => 1 - Math.pow(1 - p, 3);
  const inout = (p) => (p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2);
  const mk = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };
  const sample = (path, n = 80) => {
    const L = path.getTotalLength();
    const pts = [];
    for (let i = 0; i <= n; i += 1) {
      const p = path.getPointAtLength((L * i) / n);
      pts.push([p.x, p.y]);
    }
    return { L, pts };
  };
  const at = (S, t) => {
    const f = clamp(t) * (S.pts.length - 1);
    const i = Math.min(S.pts.length - 2, Math.floor(f));
    const r = f - i;
    const a = S.pts[i];
    const b = S.pts[i + 1];
    return [a[0] + (b[0] - a[0]) * r, a[1] + (b[1] - a[1]) * r];
  };
  const tog = (e, c, v) => e && e.classList.toggle(c, !!v);
  const setText = (e, v) => {
    if (e && e.textContent !== String(v)) e.textContent = v;
  };

  const run = (s, mod) => {
    let active = false;
    let cur = -1;
    let raf = 0;
    let t0 = 0;
    let anim = false;
    const loop = (now) => {
      raf = 0;
      if (!active) return;
      mod.frame(anim ? now - t0 : 1e9, now);
      raf = requestAnimationFrame(loop);
    };
    const check = () => {
      const a = s.classList.contains("active");
      if (!a) {
        if (active) {
          active = false;
          cancelAnimationFrame(raf);
          raf = 0;
          if (mod.leave) mod.leave();
        }
        return;
      }
      const c = +(s.dataset.cur || 0);
      if (!active) {
        active = true;
        cur = -1;
        if (mod.enter) mod.enter();
      }
      if (c !== cur) {
        anim = !RM.matches && c === cur + 1;
        cur = c;
        t0 = performance.now();
        mod.step(c, anim);
      }
      if (!raf) raf = requestAnimationFrame(loop);
    };
    new MutationObserver(check).observe(s, { attributes: true, attributeFilter: ["class", "data-cur"] });
    check();
  };

  const river = (s) => {
    const box = s.querySelector(".p3-riv");
    const cv = box.querySelector(".p3-cv");
    const ctx = cv.getContext("2d");
    const D = 2;
    cv.width = 1696 * D;
    cv.height = 540 * D;
    const SP = [[1, 4, [7, 3, 0]], [5, 4, [10, 4, 0]], [9, 4, [7, 5, 2]], [13, 4, [5, 5, 1]], [17, 3, [0, 9, 3]], [20, 3, [3, 4, 3]]];
    const WK = 38;
    const X0 = 260;
    const BX = 1250;
    const BB = 460;
    const now = box.querySelector(".p3-now");
    const counts = [...box.querySelectorAll(".p3-bc")];
    const total = box.querySelector(".p3-tn");
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const fill = [0, 0, 0];
    const dots = [];
    const lastLand = [];
    SP.forEach(([w0, n, c], si) => {
      const x0 = X0 + (w0 - 1) * WK;
      const w = n * WK - 4;
      const tot = c[0] + c[1] + c[2];
      const segs = [];
      let acc = 0;
      c.forEach((v) => {
        segs.push([x0 + (w * acc) / tot, (w * v) / tot]);
        acc += v;
      });
      const bag = [];
      c.forEach((v, j) => {
        for (let i = 0; i < v; i += 1) bag.push(j);
      });
      for (let i = bag.length - 1; i > 0; i -= 1) {
        const r = Math.floor(rnd() * (i + 1));
        [bag[i], bag[r]] = [bag[r], bag[i]];
      }
      bag.forEach((j, d) => {
        const slot = fill[j]++;
        const [sx, sw] = segs[j];
        const x1 = BX + j * 150 + 4 + (slot % 5) * 26 + 13;
        const y1 = BB - 4 - Math.floor(slot / 5) * 26 - 13;
        const xs = sx + 6 + rnd() * Math.max(1, sw - 12);
        const ys = 76 + si * 64 + 28;
        dots.push({ s: si + 1, j, xs, ys, x1, y1, cx: (xs + x1) / 2 + (rnd() - 0.5) * 80, cy: Math.min(ys, y1) - 150 - rnd() * 90, a: 650 + d * 75 });
      });
      lastLand.push(650 + (bag.length - 1) * 75 + 950);
    });
    const st = { k: 0, anim: false };
    return {
      step(k, anim) {
        st.k = k;
        st.anim = anim;
        box.dataset.k = k;
        now.style.left = `${k ? X0 + (SP[k - 1][0] - 1 + SP[k - 1][1]) * WK : X0}px`;
      },
      frame(T) {
        const P = pal();
        const col = [P.red, P.amber, P.blue];
        ctx.setTransform(D, 0, 0, D, 0, 0);
        ctx.clearRect(0, 0, 1696, 540);
        const landed = [0, 0, 0];
        const k = st.k;
        for (const d of dots) {
          if (d.s > k) continue;
          let x = d.x1;
          let y = d.y1;
          let live = false;
          let ring = -1;
          if (d.s === k && st.anim) {
            const t = (T - d.a) / 950;
            if (t < 0) continue;
            if (t < 1) {
              const e = inout(t);
              const u = 1 - e;
              x = u * u * d.xs + 2 * u * e * d.cx + e * e * d.x1;
              y = u * u * d.ys + 2 * u * e * d.cy + e * e * d.y1;
              live = true;
              for (let q = 1; q <= 4; q += 1) {
                const e2 = inout(clamp(t - q * 0.035));
                const u2 = 1 - e2;
                ctx.globalAlpha = 0.28 - q * 0.06;
                ctx.fillStyle = col[d.j];
                ctx.beginPath();
                ctx.arc(u2 * u2 * d.xs + 2 * u2 * e2 * d.cx + e2 * e2 * d.x1, u2 * u2 * d.ys + 2 * u2 * e2 * d.cy + e2 * e2 * d.y1, 10 - q, 0, 6.3);
                ctx.fill();
              }
            } else {
              landed[d.j] += 1;
              if (t < 1.5) ring = (t - 1) / 0.5;
            }
          } else landed[d.j] += 1;
          ctx.globalAlpha = 1;
          ctx.fillStyle = col[d.j];
          ctx.shadowColor = col[d.j];
          ctx.shadowBlur = d.s === k ? 14 : 0;
          ctx.beginPath();
          ctx.arc(x, y, live ? 11 : 10, 0, 6.3);
          ctx.fill();
          ctx.shadowBlur = 0;
          if (d.s !== k) {
            ctx.globalAlpha = 0.28;
            ctx.fillStyle = P.panel;
            ctx.beginPath();
            ctx.arc(x, y, 4, 0, 6.3);
            ctx.fill();
          }
          if (ring >= 0) {
            ctx.globalAlpha = 1 - ring;
            ctx.strokeStyle = col[d.j];
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.arc(x, y, 10 + ring * 18, 0, 6.3);
            ctx.stroke();
          }
        }
        ctx.globalAlpha = 1;
        counts.forEach((c, j) => setText(c, landed[j]));
        setText(total, landed[0] + landed[1] + landed[2]);
        tog(box, "fin", k === 6 && (!st.anim || T > lastLand[5] + 200));
      },
    };
  };

  const request = (s) => {
    const box = s.querySelector(".p3-req");
    const svg = box.querySelector(".p3-wires");
    const q = (sel) => box.querySelector(sel);
    const card = (n) => q(`.p3-cd[data-n="${n}"]`);
    const P = {
      web: "M280 105 C312 105 310 140 340 140",
      app: "M280 315 C312 315 310 300 340 300",
      up: "M130 400 C130 455 160 455 220 455 L690 455 C720 455 720 425 750 425",
      c1: "M702 210 C738 210 738 156 776 156",
      c2: "M702 210 C738 210 738 216 776 216",
      disp: "M1124 216 C1182 216 1176 170 1230 170",
      take: "M1440 110 L1500 110",
      ai: "M1598 200 L1598 240",
      files: "M1150 425 C1300 425 1350 400 1500 400",
      back: "M1500 170 C1462 170 1462 344 1400 344 L1226 344 C1170 344 1176 234 1124 234",
    };
    const wires = {};
    const flows = {};
    const geo = {};
    for (const k in P) {
      wires[k] = mk("path", { class: "p3-w", d: P[k] }, svg);
      flows[k] = mk("path", { class: "p3-fl", d: P[k] }, svg);
    }
    const lab = (x, y, t, a = "middle") => {
      const e = mk("text", { class: "p3-wl", x, y, "text-anchor": a }, svg);
      e.textContent = t;
      return e;
    };
    const lUp = lab(440, 444, "upload link");
    const lFiles = lab(1325, 448, "reads the files");
    const lBack = lab(1312, 376, "kept, with its error");
    const pk = (cls) => {
      const g = mk("g", { class: `p3-pk ${cls}`, opacity: 0 }, svg);
      mk("circle", { r: 22, class: "h" }, g);
      mk("circle", { r: 10 }, g);
      return g;
    };
    const packs = { a: pk(""), b: pk(""), ph: pk("ph"), bk: pk("bk") };
    const dock = q(".p3-dock");
    const gates = [...box.querySelectorAll(".p3-gt")];
    const rows = [...box.querySelectorAll(".p3-rw")];
    const runB = q(".p3-run");
    const commit = q(".p3-commit");
    const slots = [...box.querySelectorAll(".p3-q i")];
    const ws = q(".p3-ws");
    const tools = [...box.querySelectorAll(".p3-al .lg")];
    const out = q(".p3-out");
    let built = false;
    let dockL = 0;
    const build = () => {
      if (built) return;
      for (const k in P) {
        geo[k] = sample(wires[k]);
        wires[k].style.strokeDasharray = geo[k].L;
      }
      dockL = dock.getTotalLength();
      dock.style.strokeDasharray = `14 10`;
      built = true;
    };
    const st = { k: 0 };
    const draw = (k, p, cls) => {
      const w = wires[k];
      w.style.strokeDasharray = cls === "bad" || cls === "old" ? "9 9" : geo[k].L;
      w.style.strokeDashoffset = cls === "bad" || cls === "old" ? 0 : geo[k].L * (1 - p);
      w.style.opacity = p > 0 ? 1 : 0;
      tog(w, "lit", p > 0 && !cls);
      tog(w, "bad", cls === "bad");
      tog(w, "old", cls === "old");
      tog(flows[k], "on", p >= 1 && !cls);
    };
    const move = (g, k, t) => {
      if (t <= 0 || t >= 1) {
        g.setAttribute("opacity", 0);
        return;
      }
      const [x, y] = at(geo[k], ease(t));
      g.setAttribute("opacity", 1);
      g.setAttribute("transform", `translate(${x} ${y})`);
    };
    return {
      enter: build,
      step(k) {
        build();
        st.k = k;
        for (let i = 1; i <= 5; i += 1) tog(box, `p3-k${i}`, k >= i);
      },
      frame(T) {
        const k = st.k;
        const B = 1e9;
        const t = (a, d, kk) => (k > kk ? 1 : k === kk ? prog(T, a, d) : 0);
        draw("app", t(0, 500, 1));
        draw("web", t(250, 500, 1));
        draw("up", t(150, 900, 1));
        draw("c1", t(0, 600, 2));
        draw("c2", t(0, 600, 2));
        draw("disp", t(0, 700, 3));
        draw("take", t(1500, 400, 3));
        const bp = t(2900, 900, 3);
        draw("back", bp, k === 3 ? "bad" : "old");
        draw("ai", t(1800, 300, 4));
        draw("files", t(1900, 900, 4));
        tog(lUp, "on", k >= 1);
        tog(lFiles, "on", k >= 4 && (k > 4 || T > 1900));
        tog(lBack, "on", k === 3 && T > 2900);
        const live = T < B / 2;
        Object.values(packs).forEach((g) => g.setAttribute("opacity", 0));
        if (k === 1 && live) {
          move(packs.a, "app", prog(T, 0, 900));
          move(packs.ph, "up", prog(T, 150, 1300));
        } else if (k === 2 && live) {
          move(packs.a, "c1", prog(T, 0, 900));
          move(packs.b, "c2", prog(T, 0, 900));
        } else if (k === 3 && live) {
          const p1 = prog(T, 0, 1000);
          const p2 = prog(T, 1500, 500);
          if (p1 > 0 && p1 < 1) move(packs.a, "disp", p1);
          else if (p2 > 0) move(packs.a, "take", p2);
          move(packs.bk, "back", prog(T, 2900, 1000));
        } else if (k === 4 && live) {
          const p1 = prog(T, 0, 900);
          const p2 = prog(T, 1300, 500);
          if (p1 > 0 && p1 < 1) move(packs.a, "disp", p1);
          else if (p2 > 0) move(packs.a, "take", p2);
          move(packs.ph, "files", prog(T, 1900, 900));
        }
        gates.forEach((g, i) => tog(g, "on", k > 1 || (k === 1 && T > 900 + i * 300)));
        tog(card("srv"), "hot", k === 1 && T > 800 && T < 2300);
        tog(card("s3"), "hot", (k === 1 && T > 1450 && T < 2300) || (k === 4 && T > 1700 && T < 2600));
        rows.forEach((r) => tog(r, "on", k > 2 || (k === 2 && T > 900)));
        tog(card("pg"), "tx2", k === 2 && T > 900);
        tog(card("pg"), "hot", (k === 2 && T > 900 && T < 2400) || (k === 3 && T > 3900 && T < 4900));
        tog(commit, "on", k > 2 || (k === 2 && T > 1150));
        let rt = "";
        let rc = "";
        if (k === 2) rt = "run 1";
        else if (k === 3) {
          if (T < 1000) rt = "run 1";
          else if (T < 3900) rt = "run 1 · sent";
          else {
            rt = "run 1 · error";
            rc = "bad";
          }
        } else if (k === 4) {
          if (T < 900) rt = "run 2";
          else if (T < 3400) rt = "run 2 · sent";
          else {
            rt = "run 2 · done";
            rc = "ok";
          }
        } else if (k === 5) {
          rt = "run 2 · done";
          rc = "ok";
        }
        if (rt) setText(runB, rt);
        tog(runB, "on", !!rt && (k > 2 || T > 1000));
        tog(runB, "bad", rc === "bad");
        tog(runB, "ok", rc === "ok");
        const inQ = (k === 3 && T > 1000 && T < 1500) || (k === 4 && T > 900 && T < 1300);
        tog(slots[0], "on", inQ);
        setText(slots[0], inQ ? (k === 3 ? "outbox:row:1" : "outbox:row:2") : "");
        tog(card("redis"), "hot", inQ);
        let wt = "waiting";
        let wc = "";
        if (k === 3) {
          if (T >= 2000 && T < 2700) {
            wt = "run 1";
            wc = "run";
          } else if (T >= 2700) {
            wt = "stopped";
            wc = "bad";
          }
        } else if (k === 4) {
          if (T >= 1800 && T < 3400) {
            wt = "run 2";
            wc = "run";
          } else if (T >= 3400) {
            wt = "done";
            wc = "run";
          }
        } else if (k === 5) {
          wt = "done";
          wc = "run";
        }
        setText(ws, wt);
        tog(ws, "run", wc === "run");
        tog(ws, "bad", wc === "bad");
        tog(card("wrk"), "crash", k === 3 && T >= 2700);
        tools.forEach((e, i) => tog(e, "on", k > 4 || (k === 4 && T > 2000 + i * 250)));
        tog(card("ai"), "hot", k === 4 && T > 2000 && T < 3600);
        tog(out, "on", k > 4 || (k === 4 && T > 3200));
        dock.style.strokeDasharray = k === 5 && T < 1500 ? `${dockL * prog(T, 0, 1400)} ${dockL}` : "14 10";
      },
    };
  };

  const sky = (s) => {
    const con = s.querySelector(".p3-con");
    const area = con.querySelector(".p3-sky");
    const cv = area.querySelector(".p3-cv");
    const ctx = cv.getContext("2d");
    const D = 2;
    const CW = 1120;
    const CH = 660;
    cv.width = CW * D;
    cv.height = CH * D;
    const HOME = { ts: [85, 215], nextjs: [250, 105], expo: [250, 330], python: [560, 95], fastapi: [500, 280], pg: [760, 190], redis: [985, 95], s3: [720, 430], worker: [905, 320], opencv: [1050, 245], ocr: [978, 455], sk: [860, 568], gemini: [1045, 572], pw: [600, 558], tests: [400, 515], docker: [95, 558] };
    const GC = { A: "blue", S: "redt", D: "amber", I: "mint", Q: "admin" };
    const nodes = {};
    area.querySelectorAll(".p3-nd").forEach((e, i) => {
      const id = e.dataset.t;
      const [hx, hy] = HOME[id];
      nodes[id] = { e, g: e.dataset.g, hx, hy, x: hx, y: hy, vx: 0, vy: 0, ph: i * 1.7 };
    });
    const E = [
      ["ts", "nextjs", "A", ""],
      ["ts", "expo", "A", ""],
      ["nextjs", "fastapi", "A", "typed requests"],
      ["expo", "fastapi", "A", "the same API"],
      ["expo", "s3", "A", "upload links"],
      ["python", "fastapi", "S", "every rule"],
      ["fastapi", "pg", "S", "data + job"],
      ["pg", "redis", "D", "outbox jobs"],
      ["redis", "worker", "D", ""],
      ["s3", "worker", "D", "reads the files"],
      ["worker", "ocr", "I", ""],
      ["worker", "opencv", "I", ""],
      ["worker", "sk", "I", ""],
      ["worker", "gemini", "I", ""],
      ["worker", "pw", "I", ""],
      ["tests", "fastapi", "Q", ""],
      ["tests", "nextjs", "Q", ""],
      ["tests", "expo", "Q", ""],
      ["pw", "nextjs", "Q", ""],
    ].map(([a, b, g, l], i) => ({ a, b, g, l, bend: ((i * 37) % 5) - 2 }));
    const ORDER = [null, "A", "S", "D", "I", "Q", "ALL"];
    const st = { k: 0, anim: false, last: 0 };
    const litG = (g) => {
      const G = ORDER[st.k];
      if (G === "ALL") return true;
      if (g === "H") return G === "D" || G === "I";
      return g === G;
    };
    const edgeOn = (ed) => ORDER[st.k] === "ALL" || ed.g === ORDER[st.k];
    const ctrl = (A, B, bend) => {
      const mx = (A.x + B.x) / 2;
      const my = (A.y + B.y) / 2;
      const dx = B.x - A.x;
      const dy = B.y - A.y;
      const L = Math.hypot(dx, dy) || 1;
      const o = bend * 14 + 18;
      return [mx - (dy / L) * o, my + (dx / L) * o];
    };
    const qpt = (A, C, B, t) => {
      const u = 1 - t;
      return [u * u * A.x + 2 * u * t * C[0] + t * t * B.x, u * u * A.y + 2 * u * t * C[1] + t * t * B.y];
    };
    return {
      enter() {
        st.last = 0;
      },
      step(k, anim) {
        st.k = k;
        st.anim = anim;
        if (k === 0 && anim) {
          Object.values(nodes).forEach((n, i) => {
            const a = i * 2.4;
            n.x = 560 + Math.cos(a) * 30;
            n.y = 330 + Math.sin(a) * 30;
            n.vx = Math.cos(a) * 6;
            n.vy = Math.sin(a) * 6;
          });
        } else if (!anim) {
          Object.values(nodes).forEach((n) => {
            n.x = n.hx;
            n.y = n.hy;
            n.vx = 0;
            n.vy = 0;
          });
        }
        const G = ORDER[k];
        tog(con, "p3-dim", k >= 1 && k <= 5);
        const near = new Set();
        E.forEach((ed) => {
          if (edgeOn(ed)) {
            near.add(ed.a);
            near.add(ed.b);
          }
        });
        Object.entries(nodes).forEach(([id, n]) => {
          tog(n.e, "lit", G && litG(n.g));
          tog(n.e, "near", near.has(id));
        });
      },
      leave() {},
      frame(T, now) {
        const P = pal();
        const dt = st.last ? Math.min(40, now - st.last) : 16;
        st.last = now;
        const f = dt / 16;
        const list = Object.values(nodes);
        const still = RM.matches;
        for (const n of list) {
          const tx = n.hx + (still ? 0 : Math.sin(now * 0.0006 + n.ph) * 7);
          const ty = n.hy + (still ? 0 : Math.cos(now * 0.0005 + n.ph * 1.3) * 6);
          n.vx += (tx - n.x) * 0.012 * f;
          n.vy += (ty - n.y) * 0.012 * f;
        }
        for (let i = 0; i < list.length; i += 1) {
          for (let j = i + 1; j < list.length; j += 1) {
            const a = list[i];
            const b = list[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const d = Math.hypot(dx, dy) || 1;
            if (d < 120) {
              const p = ((120 - d) / 120) * 0.5 * f;
              a.vx -= (dx / d) * p;
              a.vy -= (dy / d) * p;
              b.vx += (dx / d) * p;
              b.vy += (dy / d) * p;
            }
          }
        }
        for (const n of list) {
          n.vx *= Math.pow(0.86, f);
          n.vy *= Math.pow(0.86, f);
          n.x += n.vx * f;
          n.y += n.vy * f;
          if (still) {
            n.x = n.hx;
            n.y = n.hy;
          }
          n.e.style.transform = `translate(${n.x.toFixed(1)}px,${n.y.toFixed(1)}px)`;
        }
        ctx.setTransform(D, 0, 0, D, 0, 0);
        ctx.clearRect(0, 0, CW, CH);
        const k = st.k;
        const labels = [];
        for (const ed of E) {
          const A = nodes[ed.a];
          const B = nodes[ed.b];
          const C = ctrl(A, B, ed.bend);
          const on = edgeOn(ed);
          const col = P[GC[ed.g]];
          const p = on ? (st.anim ? ease(prog(T, 200, 700)) : 1) : 1;
          ctx.strokeStyle = on ? col : P.line2;
          ctx.globalAlpha = on ? 0.85 : k === 0 ? 0.55 : 0.32;
          ctx.lineWidth = on ? 3 : 1.6;
          ctx.setLineDash(on ? [] : [5, 7]);
          ctx.beginPath();
          ctx.moveTo(A.x, A.y);
          if (on && p < 1) {
            for (let q = 1; q <= 24; q += 1) {
              const [x, y] = qpt(A, C, B, (q / 24) * p);
              ctx.lineTo(x, y);
            }
          } else ctx.quadraticCurveTo(C[0], C[1], B.x, B.y);
          ctx.stroke();
          ctx.setLineDash([]);
          if (on && p >= 1) {
            const len = Math.hypot(B.x - A.x, B.y - A.y);
            const n = 3;
            for (let i = 0; i < n; i += 1) {
              const t = (((now * 0.16) / len + i / n) % 1 + 1) % 1;
              const [x, y] = qpt(A, C, B, still ? (i + 0.5) / n : t);
              ctx.globalAlpha = 1;
              ctx.fillStyle = col;
              ctx.shadowColor = col;
              ctx.shadowBlur = 12;
              ctx.beginPath();
              ctx.arc(x, y, 5, 0, 6.3);
              ctx.fill();
              ctx.shadowBlur = 0;
            }
            if (ed.l && k >= 1 && k <= 5) labels.push([qpt(A, C, B, 0.5), ed.l, col, len]);
          }
        }
        ctx.globalAlpha = 1;
        ctx.font = `600 20px ${P.fs}`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        for (const [[x, y], l, col, len] of labels) {
          const w = ctx.measureText(l).width + 22;
          if (len < w + 112) continue;
          ctx.fillStyle = P.panel;
          ctx.strokeStyle = col;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.roundRect(x - w / 2, y - 16, w, 32, 16);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = P.text;
          ctx.fillText(l, x, y + 1);
        }
        if (k === 1 || k === 2 || k === 3 || k === 4) {
          const G = ORDER[k];
          const r = st.anim ? prog(T, 0, 900) : 1;
          if (r < 1) {
            for (const n of list) {
              if (n.g !== G) continue;
              ctx.globalAlpha = 1 - r;
              ctx.strokeStyle = P[GC[G]];
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.arc(n.x, n.y, 40 + r * 70, 0, 6.3);
              ctx.stroke();
            }
          }
        }
        const dk = nodes.docker;
        if (k >= 5) {
          const wave = k === 5 && st.anim ? T * 1.1 : 1e9;
          if (wave < 1500) {
            ctx.globalAlpha = clamp(1 - wave / 1500);
            ctx.strokeStyle = P.admin;
            ctx.lineWidth = 5;
            ctx.beginPath();
            ctx.arc(dk.x, dk.y, wave, 0, 6.3);
            ctx.stroke();
          }
          for (const n of list) {
            const d = Math.hypot(n.x - dk.x, n.y - dk.y);
            tog(n.e, "hit", wave >= d && wave < d + 520);
          }
          const fp = k === 5 && st.anim ? prog(T, 900, 900) : 1;
          ctx.globalAlpha = fp;
          ctx.strokeStyle = P.admin;
          ctx.lineWidth = 3;
          ctx.setLineDash([14, 10]);
          ctx.beginPath();
          ctx.roundRect(6, 6, CW - 12, CH - 12, 22);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.font = `700 20px ${P.fm}`;
          ctx.textAlign = "left";
          const tl = "DOCKER · ONE COMMAND STARTS ALL OF THIS";
          const tw = ctx.measureText(tl).width;
          ctx.fillStyle = P.bg;
          ctx.fillRect(CW - tw - 54, 0, tw + 24, 14);
          ctx.fillStyle = P.admin;
          ctx.fillText(tl, CW - tw - 42, 8);
        } else list.forEach((n) => tog(n.e, "hit", false));
        ctx.globalAlpha = 1;
      },
    };
  };

  const dfd = (s) => {
    const svg = s.querySelector(".p3-g");
    const rail = [...s.querySelectorAll(".p3-rail span")];
    const caps = [...s.querySelectorAll(".p3-dcap p")];
    const L = 95;
    const R = 1601;
    const PL = 490;
    const PR = 1196;
    const DX = 848;
    const Y = [60, 200, 340, 480];
    const N = {
      vis: { k: "ent", x: L, y: Y[0], t: ["Visitor"], c: "--c-visitor", i: "i-fig" },
      buy: { k: "ent", x: L, y: Y[1], t: ["Buyer"], c: "--c-buyer", i: "i-fig" },
      sto: { k: "ent", x: L, y: Y[2], t: ["Store owner"], c: "--c-store", i: "i-fig" },
      del: { k: "ent", x: L, y: Y[3], t: ["Delivery", "company"], c: "--c-delivery", i: "i-fig" },
      aisv: { k: "ent", x: R, y: Y[0], t: ["AI services"], c: "--c-ext", i: "i-robot" },
      mod: { k: "ent", x: R, y: Y[1], t: ["Moderator"], c: "--c-moderator", i: "i-fig" },
      pages: { k: "ent", x: R, y: Y[2], t: ["Store pages"], c: "--c-ext", i: "i-web" },
      adm: { k: "ent", x: R, y: Y[3], t: ["Administrator"], c: "--c-admin", i: "i-fig" },
      p1: { k: "pr", n: 1, x: PL, y: Y[0], t: ["Check a store"], i: "i-search" },
      p2: { k: "pr", n: 2, x: PL, y: Y[1], t: ["Report with proof"], i: "i-photo" },
      p7: { k: "pr", n: 7, x: PL, y: Y[2], t: ["Communities"], i: "i-chat" },
      p6: { k: "pr", n: 6, x: PL, y: Y[3], t: ["Buy and sell"], i: "i-box" },
      p4: { k: "pr", n: 4, x: PR, y: Y[0], t: ["Compute the", "trust level"], i: "i-shield" },
      p3: { k: "pr", n: 3, x: PR, y: Y[1], t: ["Review and decide"], i: "i-users" },
      p5: { k: "pr", n: 5, x: PR, y: Y[2], t: ["Verify a store"], i: "i-link" },
      p8: { k: "pr", n: 8, x: PR, y: Y[3], t: ["Run the platform"], i: "i-server" },
      d1: { k: "ds", tag: "D1", x: DX, y: Y[0], t: ["Trust facts"] },
      d2: { k: "ds", tag: "D2", x: DX, y: Y[1], t: ["Claims + proof"] },
      d3: { k: "ds", tag: "D3", x: DX, y: Y[2], t: ["Identities"] },
      d4: { k: "ds", tag: "D4", x: DX, y: Y[3], t: ["Orders + chat"] },
    };
    const half = (n) => (n.k === "ent" ? [95, 38] : n.k === "pr" ? [125, 38] : [115, 32]);
    const ES = [
      [1, "vis", "p1", "link / number", "--c-visitor", -13],
      [1, "p1", "vis", "facts + level", "--c-visitor", -13],
      [1, "d1", "p1", "reads", "--redt", 0],
      [2, "buy", "p2", "claim + photo", "--c-buyer", 0],
      [2, "p2", "d2", "saved", "--redt", 0],
      [2, "sto", "p2", "answer + proof", "--c-store", 0, 0.5, 0, null, [242, 286]],
      [2, "del", "p2", "", "--c-delivery", 0],
      [3, "d2", "p3", "claims", "--redt", 0],
      [3, "p3", "mod", "proof to check", "--c-moderator", -13],
      [3, "mod", "p3", "decision + reason", "--c-moderator", -13],
      [3, "aisv", "p3", "brief, no verdict", "--c-ext", 0, 0.28],
      [4, "p3", "p4", "verified claims", "--redt", 0],
      [4, "p4", "d1", "level", "--redt", 0],
      [4, "d1", "p1", "", "--redt", 0, 0.5, 2],
      [5, "sto", "p5", "a code placed on its page", "--c-store", 0, 0.5, 0, "M190 352 C290 352 296 270 380 270 L1010 270 C1050 270 1060 316 1072 326", [760, 270]],
      [5, "p5", "pages", "reads the page", "--c-ext", -13],
      [5, "pages", "p5", "code found", "--c-ext", -13],
      [5, "p5", "d3", "Vérifiée", "--redt", 0],
      [6, "buy", "p6", "order", "--c-buyer", 0, 0.5, 0, null, [292, 338]],
      [6, "sto", "p6", "products", "--c-store", 0, 0.5],
      [6, "p6", "del", "parcel", "--c-delivery", 0],
      [6, "p6", "d4", "saved", "--redt", 0],
      [7, "buy", "p7", "posts", "--c-buyer", 0, 0.5, 0, null, [232, 246]],
      [7, "p7", "p2", "insult? file a claim", "--redt", 0],
      [7, "adm", "p8", "settings · health", "--c-admin", 0],
      [7, "p8", "d4", "watches", "--redt", 0],
    ];
    const SEQ = [[0], [1], [2], [3, 4], [5], [6], [7, 8]];
    const defs = mk("defs", {}, svg);
    const mkr = mk("marker", { id: "p3arr", viewBox: "0 0 10 10", refX: 8.5, refY: 5, markerWidth: 5, markerHeight: 5, orient: "auto" }, defs);
    mk("path", { d: "M0 0 L10 5 L0 10 z", fill: "context-stroke" }, mkr);
    mk("rect", { class: "p3-bnd", x: 268, y: 10, width: 1160, height: 522, rx: 30 }, svg);
    mk("rect", { class: "p3-bndl", x: 690, y: 0, width: 316, height: 22 }, svg);
    const bt = mk("text", { class: "p3-bndt", x: DX, y: 18, "text-anchor": "middle" }, svg);
    bt.textContent = "TRUSTLINKTN · THE PLATFORM";
    const eG = mk("g", {}, svg);
    const nG = mk("g", {}, svg);
    const lG = mk("g", {}, svg);
    const pG = mk("g", {}, svg);
    for (const id in N) {
      const n = N[id];
      const [hw, hh] = half(n);
      const g = mk("g", { class: `p3-n ${n.k}` }, nG);
      if (n.c) g.style.setProperty("--c", `var(${n.c})`);
      if (n.k === "ent") {
        mk("rect", { class: "bx", x: n.x - hw, y: n.y - hh, width: hw * 2, height: hh * 2, rx: 10 }, g);
        mk("use", { href: `#${n.i}`, class: "gi", x: n.x - hw + 12, y: n.y - 24, width: n.i === "i-fig" ? 34 : 40, height: n.i === "i-fig" ? 48 : 40 }, g);
      } else if (n.k === "pr") {
        mk("rect", { class: "bx", x: n.x - hw, y: n.y - hh, width: hw * 2, height: hh * 2, rx: 24 }, g);
        mk("use", { href: `#${n.i}`, class: "gi", x: n.x - hw + 14, y: n.y - 17, width: 34, height: 34 }, g);
        mk("circle", { class: "nb", cx: n.x - hw + 4, cy: n.y - hh + 4, r: 17 }, g);
        const nt = mk("text", { class: "nt", x: n.x - hw + 4, y: n.y - hh + 11 }, g);
        nt.textContent = n.n;
      } else {
        mk("rect", { class: "bg", x: n.x - hw, y: n.y - hh, width: hw * 2, height: hh * 2 }, g);
        mk("path", { class: "bx", d: `M${n.x + hw} ${n.y - hh} H${n.x - hw} V${n.y + hh} H${n.x + hw} M${n.x - hw + 48} ${n.y - hh} V${n.y + hh}` }, g);
        const tg = mk("text", { class: "tag", x: n.x - hw + 24, y: n.y + 7, "text-anchor": "middle" }, g);
        tg.textContent = n.tag;
      }
      const tx = n.k === "ds" ? n.x + 26 : n.x + (n.k === "pr" ? 24 : 22);
      n.t.forEach((line, i) => {
        const te = mk("text", { class: "t", x: tx, y: n.y + 8 + (i - (n.t.length - 1) / 2) * 26, "text-anchor": "middle" }, g);
        te.textContent = line;
      });
      n.g = g;
    }
    const edges = ES.map(([story, a, b, label, c, off, lt = 0.5, dup = 0, d, lp]) => {
      const A = N[a];
      const B = N[b];
      let path = d;
      let lx;
      let ly;
      if (!path) {
        const dx = B.x - A.x;
        const dy = B.y - A.y;
        const Ln = Math.hypot(dx, dy);
        const px = -dy / Ln;
        const py = dx / Ln;
        const ax = A.x + px * off;
        const ay = A.y + py * off;
        const bx = B.x + px * off;
        const by = B.y + py * off;
        const cut = (n, sx, sy) => {
          const [hw, hh] = half(n);
          const t = Math.min(hw / Math.max(1e-6, Math.abs(sx)), hh / Math.max(1e-6, Math.abs(sy)));
          return t;
        };
        const ta = cut(A, dx, dy);
        const tb = cut(B, dx, dy);
        const x1 = ax + dx * ta + (dx / Ln) * 4;
        const y1 = ay + dy * ta + (dy / Ln) * 4;
        const x2 = bx - dx * tb - (dx / Ln) * 10;
        const y2 = by - dy * tb - (dy / Ln) * 10;
        path = `M${x1.toFixed(1)} ${y1.toFixed(1)} L${x2.toFixed(1)} ${y2.toFixed(1)}`;
        lx = x1 + (x2 - x1) * lt + (off ? px * Math.sign(off) * 24 : 0);
        ly = y1 + (y2 - y1) * lt + (off ? py * Math.sign(off) * 24 : 0);
      }
      if (lp) [lx, ly] = lp;
      const e = mk("path", { class: "p3-e off", d: path, "marker-end": "url(#p3arr)" }, eG);
      e.style.setProperty("--c", `var(${c})`);
      let lb = null;
      if (label) {
        lb = mk("g", { class: "p3-lb" }, lG);
        lb.style.setProperty("--c", `var(${c})`);
        const r = mk("rect", { x: lx - 60, y: ly - 16, width: 120, height: 32, rx: 16 }, lb);
        const te = mk("text", { x: lx, y: ly + 7 }, lb);
        te.textContent = label;
        lb._r = r;
        lb._t = te;
        lb._x = lx;
      }
      const pts = [0, 1, 2].map(() => {
        const p = mk("circle", { class: "p3-pt", r: 5.5, opacity: 0 }, pG);
        p.style.setProperty("--c", `var(${c})`);
        return p;
      });
      return { story, a, b, e, lb, pts, dup, geo: null };
    });
    let built = false;
    const build = () => {
      if (built) return;
      edges.forEach((ed) => {
        ed.geo = sample(ed.e, 60);
        if (ed.lb) {
          const w = ed.lb._t.getComputedTextLength() + 24;
          ed.lb._r.setAttribute("x", ed.lb._x - w / 2);
          ed.lb._r.setAttribute("width", w);
        }
      });
      built = true;
    };
    const st = { k: 0, anim: false, story: 0, ts: 0 };
    const storyAt = (T) => {
      const seq = SEQ[st.k];
      if (!st.anim || seq.length === 1) return [seq[seq.length - 1], st.anim ? T : 1e9];
      return T < 2800 ? [seq[0], T] : [seq[1], T - 2800];
    };
    let shown = -1;
    const paint = (sto) => {
      if (sto === shown) return;
      shown = sto;
      const curN = new Set();
      const wasN = new Set();
      edges.forEach((ed) => {
        const cur = sto === 8 || ed.story === sto;
        const was = !cur && ed.story < sto;
        ed.e.classList.toggle("off", !cur && !was);
        ed.e.classList.toggle("was", was);
        if (ed.lb) ed.lb.classList.toggle("on", cur);
        if (cur) {
          curN.add(ed.a);
          curN.add(ed.b);
        }
        if (was) {
          wasN.add(ed.a);
          wasN.add(ed.b);
        }
      });
      for (const id in N) {
        const g = N[id].g;
        const c = curN.has(id);
        g.classList.toggle("cur", c);
        g.classList.toggle("was", sto > 0 && !c && wasN.has(id));
        g.classList.toggle("off", sto > 0 && !c && !wasN.has(id));
      }
      rail.forEach((r) => {
        const v = +r.dataset.s;
        r.classList.toggle("cur", v === sto || (sto === 8 && v <= 8));
        r.classList.toggle("was", v < sto);
      });
      caps.forEach((p) => p.classList.toggle("cur", +p.dataset.s === sto));
    };
    return {
      enter() {
        build();
        shown = -1;
      },
      step(k, anim) {
        build();
        st.k = k;
        st.anim = anim;
      },
      frame(T, now) {
        const [sto, Ts] = storyAt(T);
        paint(sto);
        const all = sto === 8;
        let i = 0;
        edges.forEach((ed) => {
          const cur = all || ed.story === sto;
          const Lg = ed.geo.L;
          if (cur && !all) {
            const p = ease(prog(Ts, 150 + i * 140, 700));
            ed.e.style.strokeDasharray = Lg;
            ed.e.style.strokeDashoffset = Lg * (1 - p);
            ed.e.setAttribute("marker-end", p > 0.92 ? "url(#p3arr)" : "");
            i += 1;
          } else {
            ed.e.style.strokeDasharray = "none";
            ed.e.style.strokeDashoffset = 0;
            ed.e.setAttribute("marker-end", ed.e.classList.contains("off") ? "" : "url(#p3arr)");
          }
          const live = cur && !RM.matches && ed.e.getAttribute("marker-end");
          const n = all ? 2 : 3;
          ed.pts.forEach((p, j) => {
            if (!live || j >= n) {
              p.setAttribute("opacity", 0);
              return;
            }
            const t = (((now * 0.17) / Lg + j / n + ed.dup * 0.17) % 1 + 1) % 1;
            const [x, y] = at(ed.geo, t);
            p.setAttribute("opacity", t < 0.08 ? t / 0.08 : t > 0.9 ? (1 - t) / 0.1 : 1);
            p.setAttribute("cx", x.toFixed(1));
            p.setAttribute("cy", y.toFixed(1));
          });
        });
      },
    };
  };

  const MODS = { river, request, sky, dfd };
  document.querySelectorAll("section.alt-p3[data-alt]").forEach((s) => {
    const f = MODS[s.dataset.alt];
    if (f) run(s, f(s));
  });
})();
