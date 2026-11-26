(() => {
  const RM = matchMedia("(prefers-reduced-motion: reduce)");
  const NS = "http://www.w3.org/2000/svg";
  const mk = (tag, attrs, parent) => {
    const el = document.createElementNS(NS, tag);
    for (const k in attrs) el.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(el);
    return el;
  };
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

  const watch = (sec, api) => {
    let on = false;
    let last = -1;
    const upd = () => {
      const a = sec.classList.contains("active");
      const n = +(sec.dataset.cur || 0);
      if (a && !on) {
        on = true;
        last = n;
        api.enter(n);
      } else if (!a && on) {
        on = false;
        last = -1;
        api.leave();
      } else if (a && n !== last) {
        const p = last;
        last = n;
        api.step(n, p);
      }
    };
    new MutationObserver(upd).observe(sec, { attributes: true, attributeFilter: ["class", "data-cur"] });
    upd();
  };

  const runner = () => {
    const raf = new Set();
    const tim = new Set();
    return {
      frame(fn) {
        const id = requestAnimationFrame((t) => {
          raf.delete(id);
          fn(t);
        });
        raf.add(id);
      },
      later(fn, ms) {
        const id = setTimeout(() => {
          tim.delete(id);
          fn();
        }, ms);
        tim.add(id);
      },
      stop() {
        raf.forEach(cancelAnimationFrame);
        tim.forEach(clearTimeout);
        raf.clear();
        tim.clear();
      },
    };
  };

  const countTo = (el, from, to, pre, ms, R) => {
    if (RM.matches || from === to) {
      el.textContent = pre + to;
      return;
    }
    const t0 = performance.now();
    const tick = (t) => {
      const p = Math.min(1, (t - t0) / ms);
      el.textContent = pre + Math.round(from + (to - from) * ease(p));
      if (p < 1) R.frame(tick);
    };
    R.frame(tick);
  };

  const life = (sec) => {
    const g = sec.querySelector(".p2l-toks");
    const R = runner();
    const geo = {};
    ["e1", "e2", "e3a", "e3b", "e3c", "e4", "e5"].forEach((k) => {
      const src = sec.querySelector("#p2l-" + k);
      geo[k] = mk("path", { d: src.getAttribute("d"), fill: "none", stroke: "none" }, g);
    });
    const at = (k, f) => {
      const p = geo[k];
      const pt = p.getPointAtLength(p.getTotalLength() * f);
      return [pt.x, pt.y];
    };
    const token = (cls) => {
      const el = mk("g", { class: "p2tk " + cls, opacity: 0 }, g);
      const halo = mk("circle", { class: "halo", r: 26 }, el);
      const tail = [];
      for (let i = 6; i >= 0; i--) tail.unshift(mk("circle", { class: "tail", r: (8 - i).toFixed(1), opacity: (0.42 - i * 0.055).toFixed(2) }, el));
      const core = mk("circle", { class: "core", r: 11 }, el);
      const t = { el, halo, core, tail, hist: [] };
      t.place = (x, y, keep) => {
        if (!keep) t.hist = [];
        t.hist.unshift([x, y]);
        t.hist.length = Math.min(t.hist.length, 14);
        [halo, core].forEach((c) => {
          c.setAttribute("cx", x);
          c.setAttribute("cy", y);
        });
        tail.forEach((c, i) => {
          const h = t.hist[Math.min(t.hist.length - 1, (i + 1) * 2)];
          c.setAttribute("cx", h[0]);
          c.setAttribute("cy", h[1]);
        });
      };
      t.show = (v) => el.setAttribute("opacity", v ? 1 : 0);
      return t;
    };
    const main = token("");
    const ends = ["e3a", "e3b", "e3c"].map(() => token(""));
    const ghost = token("gho");

    const travel = (t, k, ms, delay, done) => {
      R.later(() => {
        const t0 = performance.now();
        t.show(true);
        const tick = (now) => {
          const p = Math.min(1, (now - t0) / ms);
          const [x, y] = at(k, ease(p));
          t.place(x, y, true);
          if (p < 1) R.frame(tick);
          else {
            t.place(x, y, false);
            if (done) done();
          }
        };
        R.frame(tick);
      }, delay);
    };

    const ghostLoop = () => {
      const [x, y] = at("e4", 0);
      ghost.place(x, y);
      ghost.show(true);
      travel(ghost, "e4", 1200, 300, () => travel(ghost, "e5", 1700, 250, () => R.later(() => { ghost.show(false); R.later(ghostLoop, 500); }, 700)));
    };

    const still = (n) => {
      R.stop();
      main.el.classList.remove("pop");
      main.show(n >= 1 && n <= 3);
      if (n === 1) main.place(...at("e1", 0));
      if (n === 2) main.place(...at("e1", 1));
      if (n === 3) main.place(...at("e2", 1));
      ends.forEach((t, i) => {
        t.show(n >= 4);
        t.place(...at(["e3a", "e3b", "e3c"][i], 1));
      });
      ghost.show(n >= 5);
      ghost.place(...at("e4", 1));
    };

    const play = (n) => {
      still(n);
      if (RM.matches) return;
      if (n === 1) {
        main.el.classList.remove("pop");
        void main.el.getBoundingClientRect();
        main.el.classList.add("pop");
      }
      if (n === 2) {
        main.place(...at("e1", 0));
        travel(main, "e1", 1100, 150);
      }
      if (n === 3) {
        main.place(...at("e2", 0));
        travel(main, "e2", 1700, 150);
      }
      if (n === 4) {
        main.place(...at("e2", 1));
        main.show(true);
        ends.forEach((t) => t.show(false));
        R.later(() => main.show(false), 350);
        ends.forEach((t, i) => {
          const k = ["e3a", "e3b", "e3c"][i];
          t.place(...at(k, 0));
          travel(t, k, 1100, 250 + i * 160);
        });
      }
      if (n === 5) {
        ghost.show(false);
        R.later(ghostLoop, 300);
      }
    };

    watch(sec, {
      enter(n) {
        still(n);
        if (n === 5 && !RM.matches) {
          ghost.show(false);
          R.later(ghostLoop, 600);
        }
      },
      leave() {
        R.stop();
      },
      step(n, p) {
        if (n === p + 1) play(n);
        else {
          still(n);
          if (n === 5 && !RM.matches) {
            ghost.show(false);
            R.later(ghostLoop, 300);
          }
        }
      },
    });
  };

  const rings = (sec) => {
    const R = runner();
    const orbs = [...sec.querySelectorAll(".orb")].map((o) => {
      const cx = +o.dataset.cx;
      const cy = +o.dataset.cy;
      const r = +o.dataset.r;
      const n = +o.dataset.n;
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        mk("circle", { cx: (cx + r * Math.cos(a)).toFixed(1), cy: (cy + r * Math.sin(a)).toFixed(1), r: 8 }, o);
      }
      return { o, cx, cy, s: +o.dataset.s * 60, a: Math.random() * 360 };
    });
    const pose = () => orbs.forEach((b) => b.o.setAttribute("transform", `rotate(${b.a.toFixed(2)} ${b.cx} ${b.cy})`));
    pose();
    let tPrev = 0;
    const spin = (t) => {
      const dt = tPrev ? Math.min(0.05, (t - tPrev) / 1000) : 0;
      tPrev = t;
      orbs.forEach((b) => (b.a += b.s * dt));
      pose();
      R.frame(spin);
    };
    const rows = [...sec.querySelectorAll(".p2r-led em")];
    const fill = () => rows.forEach((e) => (e.textContent = e.dataset.pre + e.dataset.to));
    fill();
    watch(sec, {
      enter() {
        fill();
        tPrev = 0;
        if (!RM.matches) R.frame(spin);
      },
      leave() {
        R.stop();
      },
      step(n, p) {
        fill();
        if (n === p + 1)
          rows.forEach((e) => {
            if (+e.closest("[data-step]").dataset.step === n) countTo(e, 0, +e.dataset.to, e.dataset.pre, 1300, R);
          });
      },
    });
  };

  const locks = (sec) => {
    const R = runner();
    const say = sec.querySelector(".p2k-say");
    const bad = say.closest(".bad");
    const words = ["this shop is a scammer", "un vrai arnaqueur", "howa na9ab", "هذا المحل نصاب"];
    let i = 0;
    const set = (k) => {
      i = k;
      say.textContent = words[i];
      say.dir = "auto";
    };
    const cycle = () => {
      set((i + 1) % words.length);
      if (!RM.matches && sec.dataset.cur === "2") {
        bad.classList.remove("again");
        void bad.offsetWidth;
        bad.classList.add("again");
      }
      R.later(cycle, 1800);
    };
    const sync = (n) => {
      R.stop();
      bad.classList.remove("again");
      set(0);
      if (n >= 2) R.later(cycle, n === 2 ? 3200 : 1200);
    };
    watch(sec, {
      enter: sync,
      leave() {
        R.stop();
        set(0);
      },
      step: sync,
    });
  };

  const map = (sec) => {
    const svg = sec.querySelector(".p2m-svg");
    const body = sec.querySelector(".p2m-body");
    const cntEl = sec.querySelector(".p2m-n");
    const R = runner();
    const CX = 500;
    const CY = 330;
    const RR = 255;
    const G = [
      { c: "--c-visitor", lab: "VISITOR", name: "Visitor", sub: "5 use cases · no account", items: ["Look up a store or a delivery company", "Read public disputes", "Ask the assistant", "Browse the Marché", "Sign up"], note: "No account needed. Sign up uses the Messaging Gateway for the SMS code." },
      { c: "--c-buyer", lab: "BUYER", name: "Buyer", sub: "+ 9 · keeps the visitor’s 5", inh: [0], items: ["Order on the Marché", "Exchange messages", "Take part in communities", "Open a ticket", "Check a phone number", "Keep proofs of a purchase", "File a claim", "Answer a claim", "Verify store ownership"], note: "Every action with an account includes Authenticate. File a claim and Answer a claim include Analyze the evidence." },
      { c: "--c-store", lab: "STORE OWNER", name: "Store owner", sub: "+ 7 · keeps the buyer’s 14", inh: [0, 1], items: ["Report a buyer", "Check a buyer before shipping", "Manage products", "Set delivery fees", "Process store orders", "Record an order taken elsewhere", "Edit the store page"], note: "Report a buyer is a special File a claim: only for a store verified for 7 days, or with an order from that buyer." },
      { c: "--c-delivery", lab: "DELIVERY CO.", name: "Delivery company", sub: "2 + 2 at the first sign-in · its own access", items: ["Follow the claims against the company", "Answer a claim against the company", "Change the handed password", "Add a phone number"], note: "The last two extend Authenticate, at the first sign-in of a company access." },
      { c: "--c-moderator", lab: "MODERATOR", name: "Moderator", sub: "8 use cases · staff", items: ["Moderate claims", "Review store ownership", "Decide appeals", "Moderate content and tickets", "Suspend filing, lookups or an account", "Confirm links between identifiers", "Trace a leaked buyer report", "See the trust score"], note: "Moderate claims can use the AI Provider: it reads screenshots when a key is configured, and never decides a claim." },
      { c: "--c-admin", lab: "ADMIN", name: "Administrator", sub: "+ 7 · keeps the moderator’s 8", inh: [4], items: ["Change the settings", "Edit lookup lists and roles", "Create or disable a delivery company access", "Read the audit log", "Retry failed jobs", "Follow the platform health", "Supervise the AI providers and models"], note: "A delivery company access is created or disabled only at the company’s official request." },
    ];
    const EXT = [
      { name: "Messaging Gateway", ic: "#i-chat", x: 14, y: 26, end: false, links: ["Sign up", "Order on the Marché", "Exchange messages", "Add a phone number"] },
      { name: "Social Platform", ic: "#i-web", x: 986, y: 26, end: true, links: ["Verify store ownership"] },
      { name: "AI Provider", ic: "#i-robot", x: 986, y: 612, end: true, links: ["Analyze the evidence", "Moderate claims"] },
    ];
    const GAP = 1.5;
    const total = G.reduce((s, x) => s + x.items.length, 0) + G.length * GAP;
    const unit = 360 / total;
    const a0 = -90 - 2 * unit;
    const rad = (d) => (d * Math.PI) / 180;
    const pt = (deg, r) => [CX + r * Math.cos(rad(deg)), CY + r * Math.sin(rad(deg))];

    mk("circle", { class: "ring0", cx: CX, cy: CY, r: RR }, svg);
    const layer = (cls) => mk("g", { class: cls }, svg);
    const Lx = layer("p2m-x");
    const Ls = layer("p2m-s");
    const Lb = layer("p2m-b");
    const Ln = layer("p2m-n2");

    const nodes = [];
    const byName = {};
    let idx = 0;
    G.forEach((grp, gi) => {
      const first = a0 + (idx + gi * GAP) * unit;
      grp.items.forEach((name, i) => {
        const deg = a0 + (idx + gi * GAP) * unit;
        const [x, y] = pt(deg, RR);
        const n = { name, gi, step: gi + 1, x, y, deg };
        nodes.push(n);
        byName[name] = n;
        idx += 1;
        n.hal = mk("circle", { class: "hal", cx: x, cy: y, r: 16 }, Ln);
        n.dot = mk("circle", { class: "p2nd", cx: x, cy: y, r: 10, style: `--c:var(${grp.c})` }, Ln);
        mk("title", {}, n.dot).textContent = name;
      });
      const last = a0 + (idx - 1 + gi * GAP) * unit;
      const [sx, sy] = pt(first - unit * 0.45, RR + 20);
      const [ex, ey] = pt(last + unit * 0.45, RR + 20);
      const large = last - first + unit * 0.9 > 180 ? 1 : 0;
      grp.band = mk("path", { class: "p2band", d: `M${sx.toFixed(1)},${sy.toFixed(1)} A${RR + 20},${RR + 20} 0 ${large} 1 ${ex.toFixed(1)},${ey.toFixed(1)}`, style: `--c:var(${grp.c})` }, Lb);
      const mid = (first + last) / 2;
      const [lx, ly] = pt(mid, RR + 46);
      const cs = Math.cos(rad(mid));
      grp.slab = mk("text", { class: "slab", x: lx.toFixed(1), y: ly.toFixed(1), dy: "0.35em", "text-anchor": cs > 0.3 ? "start" : cs < -0.3 ? "end" : "middle", style: `--c:var(${grp.c})` }, Lb);
      grp.slab.textContent = grp.lab;
    });

    const core = mk("g", { class: "p2core" }, Ln);
    mk("circle", { cx: CX, cy: CY, r: 76 }, core);
    mk("text", { x: CX, y: CY, dy: "0.35em", "text-anchor": "middle" }, core).textContent = "Authenticate";

    const [ax, ay] = pt(38, 150);
    const an = { name: "Analyze the evidence", x: ax, y: ay, step: 2 };
    byName[an.name] = an;
    an.g = mk("g", { class: "an" }, Ln);
    mk("circle", { cx: ax, cy: ay, r: 13 }, an.g);
    mk("text", { x: ax, y: ay + 36, "text-anchor": "middle" }, an.g).textContent = "Analyze the evidence";

    const spokes = [];
    nodes.forEach((n) => {
      if (n.gi === 0) return;
      const [tx, ty] = [CX + (n.x - CX) * (80 / RR), CY + (n.y - CY) * (80 / RR)];
      const [fx, fy] = [CX + (n.x - CX) * ((RR - 14) / RR), CY + (n.y - CY) * ((RR - 14) / RR)];
      spokes.push({ step: n.step, el: mk("path", { class: "p2sp", d: `M${fx.toFixed(1)},${fy.toFixed(1)} L${tx.toFixed(1)},${ty.toFixed(1)}`, style: `--c:var(${G[n.gi].c})` }, Ls) });
    });
    ["File a claim", "Answer a claim", "Answer a claim against the company"].forEach((nm) => {
      const n = byName[nm];
      const qx = (n.x + ax) / 2 + (CX - (n.x + ax) / 2) * 0.15;
      const qy = (n.y + ay) / 2 + (CY - (n.y + ay) / 2) * 0.15;
      spokes.push({ step: n.step, el: mk("path", { class: "p2sp", d: `M${n.x.toFixed(1)},${n.y.toFixed(1)} Q${qx.toFixed(1)},${qy.toFixed(1)} ${ax.toFixed(1)},${(ay - 14).toFixed(1)}`, style: "--c:var(--redt)" }, Ls) });
    });

    const fa = byName["File a claim"];
    const rb = byName["Report a buyer"];
    const gq = pt((fa.deg + rb.deg) / 2, 175);
    const gen = mk("g", { class: "gen" }, Ls);
    mk("path", { d: `M${rb.x.toFixed(1)},${rb.y.toFixed(1)} Q${gq[0].toFixed(1)},${gq[1].toFixed(1)} ${fa.x.toFixed(1)},${fa.y.toFixed(1)}`, "marker-end": "url(#p2m-tri)" }, gen);
    const defs = mk("defs", {}, svg);
    const mkr = mk("marker", { id: "p2m-tri", viewBox: "0 0 12 12", refX: "23", refY: "6", markerWidth: "14", markerHeight: "14", orient: "auto", markerUnits: "userSpaceOnUse" }, defs);
    mk("path", { class: "genm", d: "M1,1 L11,6 L1,11 z" }, mkr);

    const exts = EXT.map((e) => {
      const g = mk("g", { class: "ext" }, Lx);
      const lines = e.links.map((nm) => {
        const n = byName[nm];
        const sx = e.x + (e.end ? -60 : 60);
        const sy = e.y + (e.y < CY ? 30 : -34);
        let d = `M${sx},${sy} L${n.x.toFixed(1)},${n.y.toFixed(1)}`;
        if (n.deg !== undefined) {
          const RO = RR + 32;
          const te = (Math.atan2(sy - CY, sx - CX) * 180) / Math.PI;
          let dl = te - n.deg;
          while (dl > 180) dl -= 360;
          while (dl <= -180) dl += 360;
          const [ox, oy] = pt(n.deg, RO);
          const [qx, qy] = pt(te, RO);
          d = `M${n.x.toFixed(1)},${n.y.toFixed(1)} L${ox.toFixed(1)},${oy.toFixed(1)} A${RO},${RO} 0 0 ${dl > 0 ? 1 : 0} ${qx.toFixed(1)},${qy.toFixed(1)} L${sx},${sy}`;
        }
        return { n, el: mk("path", { class: "xl", d }, Lx) };
      });
      const top = e.y < CY;
      const ix = e.end ? e.x - 36 : e.x;
      mk("use", { href: e.ic, x: ix, y: top ? e.y - 22 : e.y - 4, width: 36, height: 36 }, g);
      const tx = e.end ? e.x - 46 : e.x + 46;
      const t1 = mk("text", { class: "p2st", x: tx, y: top ? e.y - 8 : e.y + 10, "text-anchor": e.end ? "end" : "start" }, g);
      t1.textContent = "«external»";
      const t2 = mk("text", { class: "p2nm", x: tx, y: top ? e.y + 16 : e.y + 34, "text-anchor": e.end ? "end" : "start" }, g);
      t2.textContent = e.name;
      return { g, lines };
    });

    const render = (n) => {
      body.classList.remove("in");
      void body.offsetWidth;
      if (n === 0) {
        body.style.setProperty("--c", "var(--text)");
        body.innerHTML = `<div class="p2hd"><i></i><b>Figures 2.1 and 2.2</b></div><div class="sub">trust and reporting · commerce, communities, staff</div><ul><li class="p2lg" style="--j:0"><span class="p2kk">●</span>one dot = one use case, in its actor’s colour</li><li class="p2lg" style="--j:1"><span class="p2kk">- -</span>«include»: the action needs Authenticate</li><li class="p2lg" style="--j:2"><span class="p2kk">◇</span>three outside systems in the corners</li></ul><div class="p2nt">Six actors light up one by one, each keeping the rights it inherits.</div>`;
      } else {
        const g = G[n - 1];
        body.style.setProperty("--c", `var(${g.c})`);
        body.innerHTML = `<div class="p2hd"><i></i><b>${g.name}</b></div><div class="sub">${g.sub}</div><ul>${g.items.map((t, j) => `<li style="--j:${j}">${t}</li>`).join("")}</ul><div class="p2nt">${g.note}</div>`;
      }
      if (!RM.matches) body.classList.add("in");
    };

    const litCount = (n) => nodes.filter((x) => x.step <= n).length + (n >= 2 ? 2 : 0);
    let shownCount = 0;

    const apply = (n, fresh) => {
      const cur = n ? G[n - 1] : null;
      svg.style.setProperty("--hc", cur ? `var(${cur.c})` : "var(--text)");
      const inh = new Set(cur && cur.inh ? cur.inh : []);
      nodes.forEach((x) => {
        x.dot.classList.toggle("lit", x.step <= n);
        x.dot.classList.toggle("new", !!fresh && x.step === n && !RM.matches);
        x.hal.classList.toggle("inh", inh.has(x.gi));
      });
      G.forEach((g, gi) => {
        g.band.classList.toggle("lit", gi + 1 <= n);
        g.band.classList.toggle("cur", gi + 1 === n);
        g.slab.classList.toggle("lit", gi + 1 <= n);
      });
      spokes.forEach((s) => s.el.classList.toggle("lit", s.step <= n));
      core.classList.toggle("lit", n >= 2);
      an.g.classList.toggle("lit", n >= 2);
      gen.classList.toggle("lit", n >= 3);
      exts.forEach((e) => {
        let any = false;
        e.lines.forEach((l) => {
          const on = l.n.step <= n;
          any = any || on;
          l.el.classList.toggle("lit", on);
        });
        e.g.classList.toggle("lit", any);
      });
      render(n);
      const to = litCount(n);
      countTo(cntEl, fresh ? shownCount : to, to, "", 900, R);
      shownCount = to;
    };

    watch(sec, {
      enter(n) {
        shownCount = 0;
        apply(n, false);
        if (n === 0) cntEl.textContent = "0";
      },
      leave() {
        R.stop();
      },
      step(n, p) {
        apply(n, n === p + 1);
      },
    });
  };

  const run = (cls, fn) => document.querySelectorAll(`section.alt-p2.${cls}`).forEach(fn);
  run("p2-life", life);
  run("p2-rings", rings);
  run("p2-locks", locks);
  run("p2-map", map);
})();
