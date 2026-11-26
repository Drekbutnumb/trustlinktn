(() => {
  const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (q, r) => r.querySelector(q);
  const $$ = (q, r) => [...r.querySelectorAll(q)];
  const NS = "http://www.w3.org/2000/svg";
  const mk = (tag, attrs, parent, ns) => {
    const e = ns === false ? document.createElement(tag) : document.createElementNS(NS, tag);
    Object.entries(attrs || {}).forEach(([k, v]) => e.setAttribute(k, v));
    if (parent) parent.appendChild(e);
    return e;
  };
  const div = (cls, parent, text) => {
    const e = document.createElement(cls.split(".")[0] || "div");
    const c = cls.split(".").slice(1).join(" ");
    if (c) e.className = c;
    if (text !== undefined) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  };
  let themeKey = null;
  let themeCache = {};
  const col = (n) => {
    const k = document.documentElement.className;
    if (k !== themeKey) {
      themeKey = k;
      themeCache = {};
    }
    if (!(n in themeCache)) themeCache[n] = getComputedStyle(document.documentElement).getPropertyValue(n).trim();
    return themeCache[n];
  };
  const ease = (p) => 1 - Math.pow(1 - Math.min(1, Math.max(0, p)), 3);
  const timers = () => {
    let list = [];
    let raf = 0;
    return {
      after: (ms, fn) => list.push(setTimeout(fn, RM ? 0 : ms)),
      loop: (fn) => {
        cancelAnimationFrame(raf);
        const go = (t) => {
          if (fn(t) !== false) raf = requestAnimationFrame(go);
        };
        raf = requestAnimationFrame(go);
      },
      clear: () => {
        list.forEach(clearTimeout);
        list = [];
        cancelAnimationFrame(raf);
      },
      clearTimers: () => {
        list.forEach(clearTimeout);
        list = [];
      },
    };
  };
  const wire = (s, ctl) => {
    let active = false;
    let cur = -1;
    const check = () => {
      const a = s.classList.contains("active");
      const n = +(s.dataset.cur || 0);
      if (a && !active) {
        active = true;
        cur = n;
        ctl.enter(n);
      } else if (!a && active) {
        active = false;
        cur = -1;
        ctl.leave();
      } else if (a && n !== cur) {
        const p = cur;
        cur = n;
        ctl.step(n, p);
      }
    };
    new MutationObserver(check).observe(s, { attributes: true, attributeFilter: ["class", "data-cur"] });
    check();
  };
  const HEX = "0123456789abcdef";
  const B64 = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  const scrambleTo = (el, final, ms, pool, T) => {
    if (RM) {
      el.textContent = final;
      return;
    }
    const t0 = performance.now();
    const id = setInterval(() => {
      const p = Math.min(1, (performance.now() - t0) / ms);
      const n = Math.floor(final.length * p);
      el.textContent = [...final].map((c, i) => (i < n || c === " " || c === ":" ? c : pool[(Math.random() * pool.length) | 0])).join("");
      if (p >= 1) clearInterval(id);
    }, 40);
    T.after(ms + 80, () => clearInterval(id));
  };

  const phash = (img) => {
    const c = document.createElement("canvas");
    c.width = 32;
    c.height = 32;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(img, 0, 0, 32, 32);
    const d = g.getImageData(0, 0, 32, 32).data;
    const p = [];
    for (let i = 0; i < 1024; i += 1) p.push(0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]);
    const cos = [];
    for (let u = 0; u < 8; u += 1) for (let x = 0; x < 32; x += 1) cos.push(Math.cos((Math.PI * (2 * x + 1) * u) / 64));
    const coef = [];
    for (let u = 0; u < 8; u += 1)
      for (let v = 0; v < 8; v += 1) {
        let sum = 0;
        for (let y = 0; y < 32; y += 1) {
          const cy = cos[u * 32 + y];
          for (let x = 0; x < 32; x += 1) sum += p[y * 32 + x] * cy * cos[v * 32 + x];
        }
        coef.push(sum);
      }
    const sorted = [...coef].sort((a, b) => a - b);
    const med = (sorted[31] + sorted[32]) / 2;
    return coef.map((v) => (v > med ? 1 : 0));
  };
  const loadImg = (src) =>
    new Promise((ok, no) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = no;
      i.src = src;
    });

  const graph = (s) => {
    const T = timers();
    const ge = $(".p4-ge", s);
    const gn = $(".p4-gn", s);
    const gt = mk("g", { class: "p4-gt" }, $(".p4-gs", s));
    const hull = $(".p4-hull", s);
    const qt = $(".p4-gqt", s);
    const qr = $(".p4-gqr", s);
    const W = 1080;
    const H = 640;
    const NH = 84;
    const N = [
      { id: "old", ic: "i-web", t: "@bestdeals.demo", s: "the old name", at: 0, hx: 200, hy: 330, h0: [290, 240] },
      { id: "new", ic: "i-web", t: "@bestdeals.tn.demo", s: "the new name", at: 0, hx: 660, hy: 330, h0: [770, 430] },
      { id: "phone", ic: "i-phone", t: "+216 •• ••• •31", s: "the same phone", at: 2, lock: 1, hx: 560, hy: 170, sx: 560, sy: -160 },
      { id: "wallet", ic: "i-cash", t: "D17 wallet", s: "the same payment account", at: 2, lock: 1, hx: 480, hy: 520, sx: 480, sy: 820 },
      { id: "parcel", ic: "i-box", t: "parcel label", s: "the same sender", at: 2, lock: 1, hx: 150, hy: 520, sx: -220, sy: 600 },
      { id: "photo", img: "assets/story/robe.jpg", t: "product photo", s: "on its own page", at: 3, hx: 905, hy: 170, sx: 1320, sy: -120 },
      { id: "other", img: "assets/story/robe.jpg", t: "another page", s: "the same photo", at: 3, fo: 1, hx: 905, hy: 500, sx: 1320, sy: 760 },
    ];
    const E = [
      { a: "old", b: "new", at: 1, label: "same account, new name", oy: -64 },
      { a: "new", b: "phone", at: 2, label: "" },
      { a: "old", b: "wallet", at: 2, label: "read on a proof", oy: 0 },
      { a: "wallet", b: "parcel", at: 2, label: "" },
      { a: "new", b: "photo", at: 3, label: "" },
      { a: "photo", b: "other", at: 3, label: "only suggested", oy: 0, sug: 1 },
    ];
    const byId = {};
    N.forEach((n) => {
      byId[n.id] = n;
      n.g = mk("g", { class: `p4-nd${n.fo ? " fo" : ""}` }, gn);
      n.rect = mk("rect", { class: "b", x: 0, y: 0, height: NH, rx: 18 }, n.g);
      let tx = 66;
      if (n.ic) {
        const u = mk("use", { href: `#${n.ic}`, class: "gi", x: 16, y: 23, width: 38, height: 38 }, n.g);
        u.setAttribute("href", `#${n.ic}`);
      } else {
        const clip = `p4c-${n.id}`;
        const cp = mk("clipPath", { id: clip }, n.g);
        mk("rect", { x: 10, y: 10, width: 64, height: 64, rx: 12 }, cp);
        n.im = mk("image", { href: n.img, x: 10, y: 10, width: 64, height: 64, preserveAspectRatio: "xMidYMid slice", "clip-path": `url(#${clip})` }, n.g);
        tx = 88;
      }
      n.tt = mk("text", { class: "t", x: tx, y: 37 }, n.g);
      n.tt.textContent = n.t;
      n.ts = mk("text", { class: "s", x: tx, y: 65 }, n.g);
      n.ts.textContent = n.s;
      n.tx = tx;
      if (n.lock) n.lk = mk("use", { href: "#i-lock", class: "lk", y: 10, width: 24, height: 24 }, n.g);
      n.ring = mk("circle", { class: "ring", cy: NH / 2, r: 20 }, n.g);
      n.w = 300;
      n.x = n.hx !== undefined ? n.hx : 540;
      n.y = n.hy !== undefined ? n.hy : 330;
      n.vx = 0;
      n.vy = 0;
      n.placed = false;
      n.vis = false;
      n.op = 0;
    });
    E.forEach((e) => {
      e.na = byId[e.a];
      e.nb = byId[e.b];
      e.line = mk("line", { class: e.sug ? "sug" : "" }, ge);
      e.dots = e.sug ? [] : [0, 1].map(() => mk("circle", { r: 5.5 }, ge));
      e.pill = e.label ? mk("g", { class: e.sug ? "sug" : "" }, gt) : null;
      if (e.pill) {
        e.prect = mk("rect", { height: 36, rx: 18 }, e.pill);
        e.text = mk("text", { y: 25 }, e.pill);
        e.text.textContent = e.label;
      }
      e.vis = false;
      e.t0 = 0;
    });
    const measure = () => {
      N.forEach((n) => {
        let w = 260;
        try {
          w = Math.max(n.tt.getComputedTextLength(), n.ts.getComputedTextLength()) + n.tx + (n.lock ? 46 : 24);
        } catch (err) {
          w = 300;
        }
        n.w = Math.max(220, Math.ceil(w));
        n.rect.setAttribute("width", n.w);
        if (n.lk) n.lk.setAttribute("x", n.w - 34);
        n.ring.setAttribute("cx", n.w / 2);
      });
    };
    (async () => {
      const grids = $$(".p4-phg", s);
      grids.forEach((g) => {
        for (let i = 0; i < 64; i += 1) div("i", g);
      });
      try {
        const orig = await loadImg("assets/story/robe.jpg");
        const c = document.createElement("canvas");
        c.width = Math.round(orig.naturalWidth * 0.55);
        c.height = Math.round(orig.naturalHeight * 0.55);
        c.getContext("2d").drawImage(orig, 0, 0, c.width, c.height);
        const url = c.toDataURL("image/jpeg", 0.45);
        const copy = await loadImg(url);
        byId.other.im.setAttribute("href", url);
        const a = phash(orig);
        const b = phash(copy);
        let d = 0;
        [a, b].forEach((bits, k) =>
          [...grids[k].children].forEach((cell, i) => {
            cell.classList.toggle("b1", !!bits[i]);
            cell.classList.toggle("df", k === 1 && a[i] !== b[i]);
          })
        );
        a.forEach((v, i) => (d += v !== b[i] ? 1 : 0));
        $(".p4-phn", s).textContent = String(d);
        $(".p4-phl", s).textContent = "of 64 bits differ";
        $(".p4-phm", s).textContent = "resized copy · ≤ 6 = same";
      } catch (err) {
        $(".p4-phl", s).textContent = "bits of 64 may differ";
        $(".p4-phm", s).textContent = "for the same photo";
      }
    })();
    let n0 = 0;
    const setVis = (n, animate) => {
      const now = performance.now();
      N.forEach((x) => {
        const v = n >= x.at;
        if (v && !x.vis) {
          if (animate && x.sx !== undefined) {
            x.placed = true;
            x.age = 99;
            x.x = x.sx;
            x.y = x.sy;
            x.age = 0;
            x.vx = 0;
            x.vy = 0;
          } else if (!x.placed || !animate) {
            x.placed = true;
            x.age = 99;
            const h = n < 1 && x.h0 ? x.h0 : [x.hx, x.hy];
            x.x = h[0];
            x.y = h[1];
            x.vx = 0;
            x.vy = 0;
          }
        }
        x.vis = v;
      });
      E.forEach((e) => {
        const v = n >= e.at;
        if (v && !e.vis) e.t0 = animate ? now + 250 : now - 2000;
        e.vis = v;
      });
    };
    const sim = () => {
      const vis = N.filter((x) => x.vis);
      vis.forEach((a) => {
        const h = n0 < 1 && a.h0 ? a.h0 : [a.hx, a.hy];
        a.fx = (h[0] - a.x) * 0.035;
        a.fy = (h[1] - a.y) * 0.035;
      });
      for (let i = 0; i < vis.length; i += 1)
        for (let j = i + 1; j < vis.length; j += 1) {
          const a = vis[i];
          const b = vis[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          const d2 = Math.max(dx * dx + dy * dy, 900);
          const d = Math.sqrt(d2);
          const f = Math.min(4, 40000 / d2);
          dx /= d;
          dy /= d;
          a.fx -= dx * f;
          a.fy -= dy * f;
          b.fx += dx * f;
          b.fy += dy * f;
        }
      E.forEach((e) => {
        if (!e.vis) return;
        const a = e.na;
        const b = e.nb;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.max(1, Math.hypot(dx, dy));
        const k = 0.004 * (d - 200);
        a.fx += (dx / d) * k;
        a.fy += (dy / d) * k;
        b.fx -= (dx / d) * k;
        b.fy -= (dy / d) * k;
      });
      vis.forEach((a) => {
        a.vx = (a.vx + a.fx) * 0.84;
        a.vy = (a.vy + a.fy) * 0.84;
        const sp = Math.hypot(a.vx, a.vy);
        if (sp > 34) {
          a.vx *= 34 / sp;
          a.vy *= 34 / sp;
        }
        a.x += a.vx;
        a.y += a.vy;
      });
      for (let pass = 0; pass < 2; pass += 1)
        for (let i = 0; i < vis.length; i += 1)
          for (let j = i + 1; j < vis.length; j += 1) {
            const a = vis[i];
            const b = vis[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const ox = (a.w + b.w) / 2 + 18 - Math.abs(dx);
            const oy = NH + 20 - Math.abs(dy);
            if (ox > 0 && oy > 0) {
              if (ox < oy) {
                const m = (ox / 2) * Math.sign(dx || 1);
                a.x -= m;
                b.x += m;
              } else {
                const m = (oy / 2) * Math.sign(dy || 1);
                a.y -= m;
                b.y += m;
              }
            }
          }
    };
    const hullPath = () => {
      const pts = [];
      N.filter((x) => x.vis && !x.fo).forEach((x) => {
        const p = 24;
        pts.push([x.x - x.w / 2 - p, x.y - NH / 2 - p], [x.x + x.w / 2 + p, x.y - NH / 2 - p], [x.x + x.w / 2 + p, x.y + NH / 2 + p], [x.x - x.w / 2 - p, x.y + NH / 2 + p]);
      });
      pts.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const lo = [];
      pts.forEach((p) => {
        while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop();
        lo.push(p);
      });
      const up = [];
      [...pts].reverse().forEach((p) => {
        while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop();
        up.push(p);
      });
      const h = lo.slice(0, -1).concat(up.slice(0, -1));
      if (h.length < 3) return "";
      const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      let d = "";
      h.forEach((p, i) => {
        const nx = h[(i + 1) % h.length];
        const m1 = mid(h[(i - 1 + h.length) % h.length], p);
        const m2 = mid(p, nx);
        d += `${i ? "L" : "M"}${m1[0].toFixed(1)} ${m1[1].toFixed(1)} Q${p[0].toFixed(1)} ${p[1].toFixed(1)} ${m2[0].toFixed(1)} ${m2[1].toFixed(1)} `;
      });
      return `${d}Z`;
    };
    const draw = (now) => {
      N.forEach((x) => {
        x.op += ((x.vis ? 1 : 0) - x.op) * (RM ? 1 : 0.12);
        x.g.setAttribute("transform", `translate(${(x.x - x.w / 2).toFixed(1)},${(x.y - NH / 2).toFixed(1)})`);
        x.g.style.opacity = x.op.toFixed(3);
        x.g.style.display = x.op < 0.01 ? "none" : "";
      });
      E.forEach((e) => {
        const show = e.vis && e.na.op > 0.05 && e.nb.op > 0.05;
        const p = RM ? 1 : ease((now - e.t0) / 650);
        e.line.style.display = show && p > 0 ? "" : "none";
        const x2 = e.na.x + (e.nb.x - e.na.x) * p;
        const y2 = e.na.y + (e.nb.y - e.na.y) * p;
        e.line.setAttribute("x1", e.na.x.toFixed(1));
        e.line.setAttribute("y1", e.na.y.toFixed(1));
        e.line.setAttribute("x2", x2.toFixed(1));
        e.line.setAttribute("y2", y2.toFixed(1));
        e.line.classList.toggle("on", !e.sug && e.lit);
        if (e.sug) e.line.style.strokeDashoffset = RM ? 0 : (-now / 40) % 22;
        e.dots.forEach((c, i) => {
          const t = (now / 1500 + i * 0.5 + e.at * 0.13) % 1;
          c.style.display = show && p >= 1 && !RM ? "" : "none";
          c.setAttribute("cx", (e.na.x + (e.nb.x - e.na.x) * t).toFixed(1));
          c.setAttribute("cy", (e.na.y + (e.nb.y - e.na.y) * t).toFixed(1));
        });
        if (e.pill) {
          e.pill.style.display = show && p >= 1 ? "" : "none";
          if (!e.tw) {
            try {
              e.tw = e.text.getComputedTextLength() + 32;
            } catch (err) {
              e.tw = 300;
            }
            e.prect.setAttribute("width", e.tw);
            e.text.setAttribute("x", e.tw / 2);
          }
          e.pill.setAttribute("transform", `translate(${((e.na.x + e.nb.x) / 2 - e.tw / 2).toFixed(1)},${((e.na.y + e.nb.y) / 2 - 18 + (e.oy || 0)).toFixed(1)})`);
        }
      });
      if (n0 >= 4) hull.setAttribute("d", hullPath());
    };
    const search = (animate) => {
      const q = "@bestdeals.demo";
      const order = [["old"], ["new", "wallet"], ["phone", "photo"], ["parcel"]];
      const done = () => {
        qr.textContent = "→ 1 record · 2 names · 3 pieces · 1 photo";
        qr.classList.add("on");
      };
      if (!animate) {
        qt.textContent = q;
        order.flat().forEach((id) => byId[id].g.classList.add("hit"));
        E.forEach((e) => (e.lit = !e.sug));
        s.classList.add("p4-hullon");
        done();
        return;
      }
      s.classList.add("p4-typing");
      qt.textContent = "";
      [...q].forEach((c, i) => T.after(300 + i * 65, () => (qt.textContent += c)));
      const t1 = 300 + q.length * 65 + 250;
      order.forEach((lvl, k) =>
        T.after(t1 + k * 330, () => {
          lvl.forEach((id) => byId[id].g.classList.add("hit"));
          E.forEach((e) => {
            if (!e.sug && byId[e.a].g.classList.contains("hit") && byId[e.b].g.classList.contains("hit")) e.lit = true;
          });
        })
      );
      T.after(t1 + order.length * 330, () => s.classList.add("p4-hullon"));
      T.after(t1 + order.length * 330 + 500, done);
    };
    const resetSearch = () => {
      s.classList.remove("p4-typing", "p4-hullon");
      N.forEach((x) => x.g.classList.remove("hit"));
      E.forEach((e) => (e.lit = false));
      qt.textContent = "search a name, a number, a link";
      qr.textContent = "";
      qr.classList.remove("on");
    };
    const apply = (n, animate) => {
      T.clearTimers();
      n0 = n;
      setVis(n, animate);
      resetSearch();
      if (n >= 4) search(animate);
    };
    return {
      enter: (n) => {
        measure();
        N.forEach((x) => {
          x.vis = false;
          x.placed = false;
          x.op = 0;
        });
        E.forEach((e) => (e.vis = false));
        apply(n, false);
        for (let i = 0; i < 260; i += 1) sim();
        T.loop((now) => {
          if (!RM) sim();
          draw(now);
        });
        if (RM) {
          for (let i = 0; i < 200; i += 1) sim();
        }
      },
      step: (n, p) => {
        apply(n, n === p + 1);
        if (RM) {
          for (let i = 0; i < 300; i += 1) sim();
          draw(performance.now());
        }
      },
      leave: () => T.clear(),
    };
  };

  const score = (s) => {
    const T = timers();
    const cv = $(".p4-sc", s);
    const g = cv.getContext("2d");
    const chips = $$(".p4-signs i", s);
    const svg = $(".p4-chart svg", s);
    const ax = $(".p4-ax", svg);
    const curve = $(".p4-cv", svg);
    const pt = $(".p4-pt", svg);
    const ptl = $(".p4-ptl", svg);
    const X = (w) => 70 + (w / 4) * 550;
    const Y = (v) => 215 - (v / 100) * 195;
    const Sf = (w) => 100 * (1 - Math.exp(-w / 2));
    [0, 1, 2, 3, 4].forEach((v) => {
      const t = mk("text", { x: X(v), y: 244, "text-anchor": "middle" }, ax);
      t.textContent = v === 4 ? "ΣW 4" : String(v);
    });
    [0, 100].forEach((v) => {
      const t = mk("text", { x: 60, y: Y(v) + 7, "text-anchor": "end" }, ax);
      t.textContent = String(v);
    });
    mk("line", { x1: 70, x2: 620, y1: 215, y2: 215 }, ax);
    mk("line", { x1: 70, x2: 70, y1: 15, y2: 215 }, ax);
    let d = "";
    for (let i = 0; i <= 80; i += 1) d += `${i ? "L" : "M"}${X(i / 20).toFixed(1)} ${Y(Sf(i / 20)).toFixed(1)}`;
    curve.setAttribute("d", d);
    [[".p4-h40", ".p4-t40", 40], [".p4-h30", ".p4-t30", 30]].forEach(([l, t, v]) => {
      $(l, svg).setAttribute("y1", Y(v));
      $(l, svg).setAttribute("y2", Y(v));
      $(t, svg).setAttribute("y", Y(v) - (v === 40 ? 8 : -24));
    });
    const out = { c: $(".p4-nc", s), g: $(".p4-ngr", s), w: $(".p4-nw", s), s: $(".p4-ns", s), dv: $(".p4-dv", s), wv: $(".p4-wv", s), tt: $(".p4-tt", s), ts: $(".p4-ts", s), tier: $(".p4-tier", s), age: $(".p4-age", s) };
    const setT = (el, v) => {
      if (el.textContent !== v) el.textContent = v;
    };
    let W = 1000;
    let H = 540;
    let floor = 470;
    const BW = 116;
    const BH = 168;
    const slots = [100, 230, 360, 490, 620];
    let blocks = [];
    let st = { n: 0, t0: 0, animate: false, day: 0, claims: 0, links: 0, merged: false };
    const size = () => {
      W = cv.clientWidth || 1000;
      H = cv.clientHeight || 540;
      const k = 2;
      cv.width = W * k;
      cv.height = H * k;
      g.setTransform(k, 0, 0, k, 0, 0);
      floor = H - 64;
    };
    const mkBlock = (kind, i, tx, ty, delay, animate) => ({ kind, i, x: tx, y: animate ? -40 - delay * 0.4 : ty, vy: 0, vx: 0, tx, ty, falling: animate, delay, alpha: 1, ta: 1, born: performance.now() + (animate ? delay : -9999) });
    const deckPos = (k) => [360 + (k + 1) * 7, floor - (k + 1) * 7];
    const pileTarget = (k) => {
      const free = [0, 1, 3, 4, 0, 1, 2, 3, 4];
      const row = k < 4 ? 0 : 1;
      return [slots[free[k]], floor - row * (BH + 6)];
    };
    const build = (n, animate) => {
      T.clearTimers();
      const prevN = st.n;
      st = { n, t0: performance.now(), animate, day: n >= 4 && !animate ? 365 : 0, claims: 0, links: 0, merged: false };
      const keep = {};
      blocks.forEach((b) => (keep[`${b.kind}${b.i}`] = b));
      const nb = [];
      const reuse = (kind, i, make) => keep[`${kind}${i}`] || make();
      if (n >= 1) nb.push(reuse("a", 0, () => mkBlock("a", 0, 360, floor, 0, animate && n === 1)));
      if (n >= 2) {
        const fresh = animate && n === 2 && prevN === 1;
        for (let k = 0; k < 9; k += 1) {
          const [px, py] = fresh ? pileTarget(k) : deckPos(k);
          const old = keep[`f${k}`];
          const b = old || mkBlock("f", k, px, py, k * 110, fresh);
          if (!fresh) {
            b.tx = px;
            b.ty = py;
            b.ta = 0.32;
            b.falling = false;
            b.born = Math.min(b.born, performance.now());
            if (!old) {
              b.alpha = 0.32;
            }
          }
          nb.push(b);
        }
      }
      if (n >= 3) nb.push(reuse("b", 0, () => mkBlock("b", 0, 840, floor, 0, animate && n === 3)));
      blocks = nb;
      chips.forEach((c) => c.classList.toggle("on", n >= 2 && !(animate && n === 2 && prevN === 1)));
      if (n >= 2) {
        st.merged = true;
        st.links = 0;
      }
      if (animate && n === 2 && prevN === 1) {
        st.merged = false;
        T.after(1500, () => (st.linkT = performance.now()));
        chips.forEach((c, i) => T.after(1500 + i * 180, () => c.classList.add("on")));
        T.after(2900, () => {
          st.merged = true;
          blocks.filter((b) => b.kind === "f").forEach((b) => {
            const [px, py] = deckPos(b.i);
            b.tx = px;
            b.ty = py;
            b.ta = 0.32;
            b.falling = false;
          });
        });
      }
    };
    const weight = () => Math.pow(2, -st.day / 365);
    const rr = (x, y, w, h, r) => {
      g.beginPath();
      g.moveTo(x + r, y);
      g.arcTo(x + w, y, x + w, y + h, r);
      g.arcTo(x + w, y + h, x, y + h, r);
      g.arcTo(x, y + h, x, y, r);
      g.arcTo(x, y, x + w, y, r);
      g.closePath();
    };
    const frame = (now) => {
      if (st.n >= 4) st.day = st.animate && !RM ? 365 * ease((now - st.t0 - 300) / 2600) : 365;
      const w = weight();
      blocks.forEach((b) => {
        if (now < b.born) return;
        if (b.falling) {
          b.vy += 1.1;
          b.y += b.vy;
          if (b.y >= b.ty) {
            b.y = b.ty;
            b.vy = -b.vy * 0.34;
            if (Math.abs(b.vy) < 2) {
              b.vy = 0;
              b.falling = false;
            }
          }
        } else {
          b.vx = (b.vx + (b.tx - b.x) * 0.08) * 0.74;
          b.vy = (b.vy + (b.ty - b.y) * 0.08) * 0.74;
          b.x += b.vx;
          b.y += b.vy;
        }
        b.alpha += (b.ta - b.alpha) * 0.1;
      });
      const landed = blocks.filter((b) => now >= b.born && (b.falling ? b.y > 0 : true));
      const claims = landed.length;
      const groups = (landed.some((b) => b.kind === "a") ? 1 : 0) + (landed.some((b) => b.kind === "b") ? 1 : 0);
      const sumW = groups * w;
      const S = Sf(sumW);
      g.clearRect(0, 0, W, H);
      const text = col("--text");
      const faint = col("--faint");
      const line2 = col("--line2");
      const red = col("--red");
      const redt = col("--redt");
      const blue = col("--c-buyer");
      const fm = col("--fm");
      const fd = col("--fd");
      g.strokeStyle = line2;
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(30, floor + 1);
      g.lineTo(W - 30, floor + 1);
      g.stroke();
      g.font = `600 20px ${fm}`;
      g.textAlign = "center";
      g.fillStyle = faint;
      if (st.n >= 1) g.fillText("group A", 360, floor + 34);
      if (st.n >= 3) g.fillText("group B · a new person", 840, floor + 34);
      if (st.n === 0) {
        g.font = `500 22px ${fm}`;
        g.fillText("claims reviewed by a moderator fall here", W / 2, floor - 60);
      }
      if (st.n >= 2 && st.linkT && !st.merged && !RM) {
        const p = ease((now - st.linkT) / 900);
        const a0 = blocks.find((b) => b.kind === "a");
        g.strokeStyle = redt;
        g.lineWidth = 2.5;
        g.globalAlpha = 0.75;
        blocks.filter((b) => b.kind === "f").forEach((b) => {
          const ax0 = a0.x;
          const ay0 = a0.y - BH / 2;
          g.beginPath();
          g.moveTo(ax0, ay0);
          g.lineTo(ax0 + (b.x - ax0) * p, ay0 + (b.y - BH / 2 - ay0) * p);
          g.stroke();
        });
        g.globalAlpha = 1;
      }
      const order = [...blocks].sort((a, b) => (a.kind === "f" ? 0 : 1) - (b.kind === "f" ? 0 : 1) || b.i - a.i);
      order.forEach((b) => {
        if (now < b.born) return;
        const h = BH * w;
        const isB = b.kind === "b";
        const c = isB ? blue : red;
        g.globalAlpha = b.alpha;
        rr(b.x - BW / 2, b.y - h, BW, h, 12);
        g.fillStyle = c;
        g.globalAlpha = b.alpha * 0.16;
        g.fill();
        g.globalAlpha = b.alpha;
        g.strokeStyle = c;
        g.lineWidth = 2.5;
        g.stroke();
        if (b.kind !== "f" || !st.merged) {
          g.fillStyle = isB ? blue : redt;
          g.font = `700 28px ${fm}`;
          g.textAlign = "center";
          g.fillText(w.toFixed(2), b.x, b.y - h / 2 + 10);
        }
        g.globalAlpha = 1;
      });
      if (st.n >= 2 && st.merged) {
        g.font = `700 22px ${fd}`;
        g.fillStyle = redt;
        g.textAlign = "center";
        g.fillText("10 claims · 1 group · counts once", 380, floor - BH * w - 100);
        g.font = `500 20px ${fm}`;
        g.fillStyle = faint;
        g.fillText("only its strongest claim counts", 380, floor - BH * w - 72);
      }
      if (st.n >= 4) {
        const cx0 = 610;
        const cy0 = 44;
        const cw = 330;
        const ch = 150;
        const px = (dd) => cx0 + (dd / 730) * cw;
        const py = (v) => cy0 + ch - v * ch;
        g.strokeStyle = line2;
        g.lineWidth = 1.5;
        g.beginPath();
        g.moveTo(cx0, cy0);
        g.lineTo(cx0, cy0 + ch);
        g.lineTo(cx0 + cw, cy0 + ch);
        g.stroke();
        g.setLineDash([5, 6]);
        g.beginPath();
        g.moveTo(cx0, py(0.5));
        g.lineTo(px(365), py(0.5));
        g.lineTo(px(365), cy0 + ch);
        g.stroke();
        g.setLineDash([]);
        g.strokeStyle = redt;
        g.lineWidth = 3.5;
        g.beginPath();
        for (let dd = 0; dd <= 730; dd += 10) {
          const f = dd === 0 ? "moveTo" : "lineTo";
          g[f](px(dd), py(Math.pow(2, -dd / 365)));
        }
        g.stroke();
        g.fillStyle = red;
        g.beginPath();
        g.arc(px(st.day), py(w), 8, 0, 6.3);
        g.fill();
        g.font = `600 20px ${fm}`;
        g.fillStyle = text;
        g.textAlign = "left";
        g.fillText(`2^(−age/365) · day ${Math.round(st.day)}`, cx0 + 12, cy0 - 12);
        g.fillStyle = faint;
        g.textAlign = "center";
        g.fillText("365 days", px(365), cy0 + ch + 24);
        g.textAlign = "right";
        g.fillText("0.5", cx0 - 8, py(0.5) + 7);
        g.fillText("1", cx0 - 8, cy0 + 7);
      }
      setT(out.c, String(claims));
      setT(out.g, String(groups));
      setT(out.w, sumW.toFixed(2));
      setT(out.s, S.toFixed(1));
      setT(out.dv, w.toFixed(2));
      setT(out.wv, (st.n >= 1 ? w : 1).toFixed(2));
      out.age.classList.toggle("hot", st.n >= 4);
      pt.classList.toggle("on", st.n >= 1);
      pt.setAttribute("cx", X(sumW).toFixed(1));
      pt.setAttribute("cy", Y(S).toFixed(1));
      ptl.setAttribute("x", (X(sumW) - 20).toFixed(1));
      ptl.setAttribute("y", (Y(S) - 18).toFixed(1));
      setT(ptl, st.n >= 1 ? `S = ${S.toFixed(1)}` : "");
      const tiers = [
        ["nothing yet", "only claims a moderator reviewed count", false],
        ["Un signalement", "one reviewed claim", false],
        ["Un signalement", "10 claims, but 1 independent group", false],
        ["Corroborés", "2 groups and S ≥ 40 · shown after a moderator confirms", true],
        ["Corroborés", "S fell below 40, but the level stays until S < 30", true],
      ];
      const tr = tiers[Math.min(4, st.n)];
      const ready = st.n !== 3 || groups >= 2;
      setT(out.tt, ready ? tr[0] : tiers[2][0]);
      setT(out.ts, ready ? tr[1] : tiers[2][1]);
      out.tier.classList.toggle("hi", tr[2] && ready);
    };
    return {
      enter: (n) => {
        size();
        blocks = [];
        st.n = 0;
        build(n, false);
        const len = curve.getTotalLength();
        curve.style.transition = "none";
        curve.style.strokeDasharray = len;
        curve.style.strokeDashoffset = RM ? 0 : len;
        requestAnimationFrame(() => {
          curve.style.transition = "stroke-dashoffset 1.4s cubic-bezier(.2,.8,.2,1) .5s";
          curve.style.strokeDashoffset = 0;
        });
        T.loop(frame);
      },
      step: (n, p) => build(n, n === p + 1 && !RM),
      leave: () => T.clear(),
    };
  };

  const ocr = (s) => {
    const T = timers();
    const B = [
      [1.99, 0.98, 10.64, 5.26], [82.36, 1.35, 14.9, 4.7], [13.84, 10.24, 24.53, 6], [13.66, 15.43, 12.68, 4.89], [23.29, 25.06, 47.87, 6], [23.47, 30.24, 23.98, 5.07], [4.96, 41.17, 58.24, 5.07], [4.59, 45.61, 25.83, 5.26], [21.07, 56.35, 53.79, 5.63], [4.77, 67.09, 41.39, 5.44], [4.77, 71.91, 24.53, 5.63], [25.7, 82.65, 45.83, 5.81], [25.7, 87.65, 20.64, 5.26],
    ];
    const L = ["10:12", "4G87%", "LinaRobes", "enligne", "Bonjour,la robe en lin beige", "existeenM?", "OuienM.69DT,envoyezparD17", "au", "C'est paye,69 DT.Voici le recu.", "Recu.Envoi demainpar", "ColisExpress.", "3 jours, toujours rien. Vous", "repondez?"];
    const CK = ["The store is in the proof", "Required proofs are there", "Proof not used before", "Reporter in good standing", "Facts only, no labels", "Dates agree", "Amount is in the proof", "No signs of editing", "The type is clear", "Looks like a real screenshot", "No hidden instructions", "Filed after being reported?"];
    const boxes = B.map(([l, t, w, h]) => {
      const i = div("i", $(".p4-boxes", s));
      i.style.cssText = `left:${l}%;top:${t}%;width:${w}%;height:${h}%`;
      return i;
    });
    const lines = L.map((t, k) => {
      const r = div("div.p4-ln", $(".p4-lines", s));
      div("i", r, String(k + 1).padStart(2, "0"));
      const sp = div("span", r, t);
      if (k === 7) {
        const u = div("u", sp, "22 123 456");
        r.num = u;
      }
      return r;
    });
    const checks = CK.map((t) => {
      const c = div("div.p4-ck", $(".p4-cg", s));
      c.innerHTML = `<svg class="ic"><use href="#i-check"/></svg><span></span>`;
      c.lastChild.textContent = t;
      return c;
    });
    const beam = $(".p4-beam", s);
    const hit = $(".p4-hit", s);
    const mask = $(".p4-mask", s);
    const tag = $(".p4-tag", s);
    const sl = $(".p4-sl", s);
    const sm = $(".p4-sm", s);
    const scanState = (p) => {
      const y = p * 100;
      let c = 0;
      boxes.forEach((b, k) => {
        const on = y >= B[k][1] + B[k][3] * 0.5;
        b.classList.toggle("on", on);
        lines[k].classList.toggle("on", on);
        if (on) c += 1;
      });
      sl.textContent = String(c);
      sm.textContent = String(Math.round(130 * p));
    };
    const apply = (n, animate) => {
      T.clear();
      s.classList.remove("p4-scan");
      beam.style.opacity = 0;
      s.classList.toggle("p4-chk", n >= 3);
      s.classList.toggle("p4-hum", n >= 4);
      const phone = n >= 2;
      boxes.forEach((b, k) => b.classList.toggle("dim", phone && n < 3 && k !== 7));
      lines[7].classList.toggle("hot", phone);
      if (n < 1) {
        scanState(0);
      } else if (n === 1 && animate) {
        s.classList.add("p4-scan");
        const t0 = performance.now();
        const dur = 2200;
        T.loop((now) => {
          const p = Math.min(1, (now - t0) / dur);
          beam.style.opacity = p < 1 ? 1 : 0;
          beam.style.top = `${p * 100}%`;
          scanState(p);
          if (p >= 1) {
            s.classList.remove("p4-scan");
            return false;
          }
          return true;
        });
      } else scanState(1);
      if (!phone) {
        hit.classList.remove("on");
        tag.classList.remove("on");
        mask.classList.remove("on");
        lines[7].num.textContent = "22 123 456";
      } else if (n === 2 && animate) {
        hit.classList.add("on");
        T.after(500, () => tag.classList.add("on"));
        T.after(1500, () => {
          mask.classList.add("on");
          scrambleTo(lines[7].num, "•• ••• •••", 700, "0123456789•", T);
        });
      } else {
        hit.classList.toggle("on", n < 3);
        tag.classList.toggle("on", n < 3);
        mask.classList.add("on");
        lines[7].num.textContent = "•• ••• •••";
      }
      checks.forEach((c) => c.classList.remove("on", "run"));
      if (n >= 3) {
        if (n === 3 && animate) {
          checks.forEach((c, k) => {
            T.after(500 + k * 170, () => c.classList.add("run"));
            T.after(500 + k * 170 + 160, () => {
              c.classList.remove("run");
              c.classList.add("on");
            });
          });
        } else checks.forEach((c) => c.classList.add("on"));
      }
    };
    return {
      enter: (n) => apply(n, false),
      step: (n, p) => apply(n, n === p + 1 && !RM),
      leave: () => T.clear(),
    };
  };

  const arabizi = (s) => {
    const T = timers();
    const raw = "b3atht 150dt flouss, ma 9balt chay";
    const tx = $(".p4-tx", s);
    const chars = [...raw].map((c, i) => {
      const sp = div("span", tx, c === " " ? " " : c);
      sp.raw = c;
      return sp;
    });
    const flipIdx = [1, raw.indexOf("9balt")];
    const goneIdx = [raw.indexOf("flouss") + 5, raw.indexOf(",")];
    const wordIdx = [0, 1, 2, 3, 4].map((k) => raw.indexOf("flouss") + k);
    const ng = $(".p4-ng", s);
    const ngs = $(".p4-ngs", s);
    const grams = (w) => {
      const p = ` ${w} `;
      const out = [];
      for (let n = 2; n <= 5; n += 1) for (let i = 0; i + n <= p.length; i += 1) out.push(p.slice(i, i + n));
      return out;
    };
    const A = grams("flous");
    const Bset = new Set(grams("flouss"));
    const shared = A.filter((g) => Bset.has(g)).length;
    const tiles = [];
    const show = (g) => g.replace(/ /g, "␣");
    let row = -1;
    let lastN = 0;
    A.forEach((g) => {
      if (g.length !== lastN) {
        row += 1;
        lastN = g.length;
        const lab = div("em", ng, `${g.length}`);
        lab.style.left = "0px";
        lab.style.top = `${row * 48 + 6}px`;
      }
      const b = div("b", ng, show(g));
      b.n = g.length;
      b.fy = row * 48;
      b.sh = Bset.has(g);
      tiles.push(b);
    });
    const layout = () => {
      let x = 30;
      let last = 0;
      tiles.forEach((b) => {
        if (b.n !== last) {
          x = 30;
          last = b.n;
        }
        b.fx = x;
        x += (b.offsetWidth || b.n * 14 + 22) + 8;
      });
    };
    const tilesAt = (on, animate) => {
      if (on) layout();
      tiles.forEach((b, k) => {
        const place = () => {
          b.style.left = `${b.fx}px`;
          b.style.top = `${b.fy}px`;
          b.style.opacity = 1;
        };
        if (!on) {
          b.style.left = "160px";
          b.style.top = "-60px";
          b.style.opacity = 0;
          b.classList.remove("sh", "ns");
        } else if (animate) T.after(150 + k * 55, place);
        else place();
      });
    };
    const markShared = () => tiles.forEach((b) => b.classList.add(b.sh ? "sh" : "ns"));
    const setText = (n, animate) => {
      chars.forEach((c, i) => {
        c.className = "";
        c.textContent = c.raw === " " ? " " : c.raw;
        c.style.opacity = 1;
      });
      if (n >= 1) {
        const doFlip = () =>
          flipIdx.forEach((i) => {
            chars[i].textContent = chars[i].raw === "3" ? "a" : "q";
            chars[i].className = "fx2";
          });
        const doGone = () => goneIdx.forEach((i) => chars[i].classList.add("gone"));
        if (animate) {
          flipIdx.forEach((i) => (chars[i].className = "dg"));
          T.after(800, doFlip);
          T.after(1500, doGone);
        } else {
          doFlip();
          doGone();
        }
      }
      if (n >= 2) {
        const lift = () => wordIdx.forEach((i) => chars[i].classList.add("lift"));
        if (animate) T.after(0, lift);
        else lift();
      }
    };
    const gates = $$(".p4-gate", s);
    const ver = $(".p4-ver", s);
    const apply = (n, animate) => {
      T.clear();
      setText(n, animate && n === 1);
      tilesAt(n >= 2, animate && n === 2);
      ngs.textContent = "";
      const sum = () => {
        markShared();
        ngs.innerHTML = `Each piece gets a TF-IDF weight. With the typo <code>flouss</code>, <b></b> of these <b></b> pieces are the same.`;
        const bs = ngs.querySelectorAll("b");
        bs[0].textContent = String(shared);
        bs[1].textContent = String(A.length);
      };
      if (n >= 2) {
        if (animate && n === 2) T.after(150 + tiles.length * 55 + 700, sum);
        else sum();
      }
      gates.forEach((x) => x.classList.remove("on"));
      ver.classList.remove("on");
      if (n >= 4) {
        if (animate && n === 4) {
          gates.forEach((x, k) => T.after(400 + k * 450, () => x.classList.add("on")));
          T.after(400 + gates.length * 450, () => ver.classList.add("on"));
        } else {
          gates.forEach((x) => x.classList.add("on"));
          ver.classList.add("on");
        }
      }
    };
    return {
      enter: (n) => {
        apply(n, false);
        if (n === 0 && !RM) {
          chars.forEach((c) => (c.style.opacity = 0));
          chars.forEach((c, i) => T.after(500 + i * 55, () => (c.style.opacity = 1)));
        }
      },
      step: (n, p) => apply(n, n === p + 1 && !RM),
      leave: () => T.clear(),
    };
  };

  const crypt = (s) => {
    const T = timers();
    const typed = "22 123 456";
    const e164 = "+21622123456";
    const ty = $(".p4-ty", s);
    const hexEl = $(".p4-hex", s);
    const encEl = $(".p4-enc", s);
    const ag1 = $(".p4-ag1", s);
    const ag2 = $(".p4-ag2", s);
    const rowsEl = $(".p4-rows", s);
    const bits = $(".p4-bits", s);
    const pl = $(".p4-pl", s);
    const pr = $(".p4-pr", s);
    const rnd = (n) => {
      const a = new Uint8Array(n);
      crypto.getRandomValues(a);
      return a;
    };
    const toHex = (a) => [...a].map((b) => b.toString(16).padStart(2, "0")).join("");
    const toB64 = (a) => btoa(String.fromCharCode(...a));
    const group = (h) => h.match(/.{1,4}/g).join(" ");
    const data = { hmac: "9f3ac1e07b52d4a8", enc1: "k2:Qx81vTn0Zr4m", enc2: "k2:mP4x9QeT1v", rows: [] };
    const ready = (async () => {
      try {
        const enc = new TextEncoder().encode(e164);
        const hk = await crypto.subtle.importKey("raw", rnd(32), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
        const ak = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt"]);
        const sig = new Uint8Array(await crypto.subtle.sign("HMAC", hk, enc));
        const seal = async () => {
          const iv = rnd(12);
          const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, ak, enc));
          const all = new Uint8Array(iv.length + ct.length);
          all.set(iv);
          all.set(ct, iv.length);
          return `k2:${toB64(all)}`;
        };
        data.hmac = toHex(sig);
        data.enc1 = await seal();
        data.enc2 = await seal();
      } catch (err) {
        data.hmac = "9f3ac1e07b52d4a8";
      }
      data.rows = [
        [data.hmac, data.enc1, `k2:${toB64(rnd(30))}`, true],
        [toHex(rnd(32)), `k2:${toB64(rnd(40))}`, `k2:${toB64(rnd(30))}`, false],
        [toHex(rnd(32)), `k1:${toB64(rnd(40))}`, `k1:${toB64(rnd(30))}`, false],
      ];
      rowsEl.innerHTML = "";
      data.rows.forEach(([a, b, c, me]) => {
        const r = div("div.p4-tr", rowsEl);
        if (me) r.classList.add("me");
        [group(a), b, c].forEach((v) => {
          const sp = div("span", r, v);
          if (v.startsWith("k1")) sp.className = "k1";
        });
      });
    })();
    const particles = () => {
      bits.innerHTML = "";
      if (RM) return;
      const paths = [[pl, col("--amber")], [pr, col("--blue")]];
      const items = [];
      paths.forEach(([p, c]) => {
        const len = p.getTotalLength();
        for (let i = 0; i < 12; i += 1) {
          const t = mk("text", { fill: c, "text-anchor": "middle" }, bits);
          t.textContent = HEX[(Math.random() * 16) | 0] + HEX[(Math.random() * 16) | 0];
          items.push({ t, p, len, d: i * 70 });
        }
      });
      const t0 = performance.now();
      T.loop((now) => {
        let alive = false;
        items.forEach((it) => {
          const q = (now - t0 - it.d) / 800;
          if (q < 0 || q > 1) {
            it.t.style.opacity = 0;
            if (q < 0) alive = true;
            return;
          }
          alive = true;
          const pt = it.p.getPointAtLength(it.len * ease(q));
          it.t.setAttribute("x", pt.x.toFixed(1));
          it.t.setAttribute("y", (pt.y + 6).toFixed(1));
          it.t.style.opacity = String(Math.sin(q * Math.PI));
        });
        if (!alive) bits.innerHTML = "";
        return alive;
      });
    };
    const apply = async (n, animate, typing) => {
      T.clear();
      await ready;
      if (typing && !RM) {
        ty.textContent = "";
        [...typed].forEach((c, i) => T.after(400 + i * 90, () => (ty.textContent += c)));
      } else ty.textContent = typed;
      if (n >= 2) {
        const hx = group(data.hmac);
        if (animate && n === 2) {
          hexEl.textContent = "";
          encEl.textContent = "";
          particles();
          T.after(600, () => scrambleTo(hexEl, hx, 1100, HEX, T));
          T.after(800, () => scrambleTo(encEl, data.enc1, 1100, B64, T));
        } else {
          hexEl.textContent = hx;
          encEl.textContent = data.enc1;
        }
      } else {
        hexEl.textContent = "";
        encEl.textContent = "";
      }
      if (n >= 3) {
        const a1 = `again: ${group(data.hmac).slice(0, 29)}…`;
        const a2 = `again: ${data.enc2.slice(0, 30)}…`;
        if (animate && n === 3) {
          ag1.textContent = "";
          ag2.textContent = "";
          T.after(300, () => scrambleTo(ag1, a1, 700, HEX, T));
          T.after(450, () => scrambleTo(ag2, a2, 700, B64, T));
        } else {
          ag1.textContent = a1;
          ag2.textContent = a2;
        }
      }
    };
    return {
      enter: (n) => apply(n, false, n === 0),
      step: (n, p) => apply(n, n === p + 1 && !RM, false),
      leave: () => T.clear(),
    };
  };

  const kinds = { "p4-g": graph, "p4-s": score, "p4-o": ocr, "p4-a": arabizi, "p4-c": crypt };
  $$("section.alt-p4", document).forEach((s) => {
    const k = Object.keys(kinds).find((c) => s.classList.contains(c));
    if (k) wire(s, kinds[k](s));
  });
})();
