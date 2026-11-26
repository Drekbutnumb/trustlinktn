(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const stage = $("#stage");
  const slides = $$(".slide");
  const bar = $("#bar");
  const meta = $("#meta");
  const notes = $("#notes");
  const over = $("#over");
  let idx = 0;
  let typed = "";
  let started = null;

  const fit = () => {
    const k = Math.min(innerWidth / 1920, innerHeight / 1080);
    stage.style.transform = `scale(${k}) translate(-50%,-50%)`;
  };
  addEventListener("resize", fit);
  fit();

  slides.forEach((s) => $$(".a", s).forEach((el, i) => el.style.setProperty("--i", el.dataset.i ?? i)));

  const frags = (s) => $$(".f", s);
  const shown = (s) => frags(s).filter((f) => f.classList.contains("on")).length;

  const hooks = {};
  const fire = (s, kind) => {
    const name = s.dataset.hook;
    if (name && hooks[name] && hooks[name][kind]) hooks[name][kind](s, shown(s));
  };

  const countUp = (el) => {
    const to = parseFloat(el.dataset.count);
    const dec = (el.dataset.count.split(".")[1] || "").length;
    const t0 = performance.now();
    const dur = 1500;
    const step = (t) => {
      const p = Math.min(1, (t - t0) / dur);
      const e = 1 - Math.pow(1 - p, 3);
      el.textContent = (to * e).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
      if (p < 1 && el.isConnected) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  const scramble = (el) => {
    const final = el.dataset.scr;
    const chars = "0123456789abcdef•:+";
    let n = 0;
    const id = setInterval(() => {
      n += 1;
      el.textContent = [...final].map((c, i) => (i < n || c === " " ? c : chars[(Math.random() * chars.length) | 0])).join("");
      if (n >= final.length) clearInterval(id);
    }, 38);
  };

  const sync = (s) => {
    const list = frags(s);
    const n = shown(s);
    s.dataset.cur = n;
    list.forEach((f, i) => f.classList.toggle("cur", i === n - 1));
    const steps = $$("[data-step]", s);
    steps.forEach((el) => {
      const at = +el.dataset.step;
      el.classList.toggle("on", n >= at);
      el.classList.toggle("cur", n === at);
    });
    const prog = $(".tl .prog", s);
    if (prog) {
      const total = $$(".tl .stp", s).length;
      const k = Math.max(0, Math.min(total, n) - 1) / (total - 1);
      prog.style.width = n ? `calc((100% - 60px) * ${k})` : "0";
    }
    const view = $(".ucv", s);
    if (view) {
      const cur = [...$$(".fx", s)].filter((f) => f.classList.contains("on")).pop();
      const imgs = $$(".ucm", view);
      const which = cur && cur.dataset.img ? +cur.dataset.img : 0;
      imgs.forEach((m, i) => m.classList.toggle("off", i !== which));
      const img = imgs[which];
      const W = view.clientWidth;
      const H = view.clientHeight;
      const ratio = +(img.dataset.ratio || view.dataset.ratio);
      const bw = Math.min(W, H * ratio);
      const bh = bw / ratio;
      let sc = 1;
      let cx = 0.5;
      let cy = 0.5;
      const f = cur ? cur.dataset.focus.split(",").map(Number) : [];
      if (f.length === 4) {
        const [x1, y1, x2, y2] = f.map((v) => v / 100);
        cx = (x1 + x2) / 2;
        cy = (y1 + y2) / 2;
        sc = Math.max(1, 0.9 * Math.min(W / ((x2 - x1) * bw), H / ((y2 - y1) * bh)));
      } else if (f.length === 3) {
        [cx, cy, sc] = [f[0] / 100, f[1] / 100, f[2]];
      }
      const w = bw * sc;
      const h = bh * sc;
      const tx = W / 2 - cx * w;
      const ty = H / 2 - cy * h;
      img.style.width = `${bw}px`;
      img.style.height = `${bh}px`;
      img.style.transform = `translate(${tx}px,${ty}px) scale(${sc})`;
      view.classList.toggle("zoomed", sc > 1);
    }
    s.classList.toggle("lit", !!$(".f.lite.on", s));
    hud();
    fire(s, "step");
  };

  const hud = () => {
    const s = slides[idx];
    bar.style.width = `${((idx + 1) / slides.length) * 100}%`;
    const el = started ? Math.floor((Date.now() - started) / 1000) : 0;
    const mm = String(Math.floor(el / 60)).padStart(2, "0");
    const ss = String(el % 60).padStart(2, "0");
    const fr = frags(s).length;
    const sh = shown(s);
    const nx = slides[idx + 1];
    const dots = fr ? `<span class="dots">${Array.from({ length: fr }, (_, i) => `<i class="${i < sh ? "on" : ""}"></i>`).join("")}</span>` : "";
    const hint = sh < fr ? `${fr - sh} more on this page` : nx ? `next · ${nx.dataset.title}` : "the end";
    meta.innerHTML = `${dots}<span class="nx">${hint}</span><span>${s.dataset.part || ""}</span><span><b>${String(idx + 1).padStart(2, "0")}</b> / ${slides.length}</span><span>${mm}:${ss}</span>`;
    notes.textContent = ($("aside", s) || {}).textContent || "";
  };
  setInterval(hud, 1000);

  const go = (n, back = false) => {
    n = Math.max(0, Math.min(slides.length - 1, n));
    const leaving = slides[idx];
    if (leaving && n !== idx) fire(leaving, "leave");
    if (n !== idx) {
      const sw = document.getElementById("sweep");
      if (sw) {
        sw.classList.remove("go");
        void sw.offsetWidth;
        sw.classList.add("go");
      }
    }
    idx = n;
    slides.forEach((s, i) => {
      s.classList.toggle("active", i === idx);
      s.classList.toggle("past", i < idx);
    });
    const s = slides[idx];
    frags(s).forEach((f) => f.classList.toggle("on", back));
    $$("[data-count]", s).forEach(countUp);
    $$("[data-scr]", s).forEach(scramble);
    if (!started && idx > 0) started = Date.now();
    history.replaceState(null, "", `#${idx + 1}`);
    sync(s);
    fire(s, "enter");
    hud();
    markCrumbs();
    $$("button", over).forEach((b, i) => b.classList.toggle("cur", i === idx));
  };

  const next = () => {
    const s = slides[idx];
    const rest = frags(s).filter((f) => !f.classList.contains("on"));
    if (rest.length) {
      rest[0].classList.add("on");
      sync(s);
    } else go(idx + 1);
  };
  const prev = () => {
    const s = slides[idx];
    const on = frags(s).filter((f) => f.classList.contains("on"));
    if (on.length) {
      on.pop().classList.remove("on");
      sync(s);
    } else go(idx - 1, true);
  };

  slides.forEach((s, i) => {
    const b = document.createElement("button");
    b.innerHTML = `<i>${String(i + 1).padStart(2, "0")} · ${s.dataset.part || ""}</i>${s.dataset.title || ""}`;
    b.onclick = () => {
      over.classList.remove("on");
      go(i);
    };
    over.appendChild(b);
  });

  addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.key;
    const s = slides[idx];
    if (s.dataset.hook && hooks[s.dataset.hook] && hooks[s.dataset.hook].key && hooks[s.dataset.hook].key(s, k)) return;
    if (/^[0-9]$/.test(k)) {
      typed += k;
      return;
    }
    if (k === "Enter" && typed) {
      go(+typed - 1);
      typed = "";
      return;
    }
    typed = "";
    if (k === " " || k === "ArrowRight" || k === "PageDown" || k === "Enter" || k === "ArrowDown") {
      e.preventDefault();
      e.shiftKey ? prev() : next();
    } else if (k === "ArrowLeft" || k === "PageUp" || k === "Backspace" || k === "ArrowUp") {
      e.preventDefault();
      prev();
    } else if (k === "Home") go(0);
    else if (k === "End") go(slides.length - 1);
    else if (k === "f" || k === "F") document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen();
    else if (k === "o" || k === "O") over.classList.toggle("on");
    else if (k === "n" || k === "N") notes.classList.toggle("on");
    else if (k === "l" || k === "L") document.documentElement.classList.toggle("light");
    else if (k === "p" || k === "P") document.body.classList.toggle("laser");
    else if (k === "b" || k === "B") $("#black").classList.toggle("on");
    else if (k === "t" || k === "T") started = Date.now();
    else if (k === "q" || k === "Q") go(slides.findIndex((x) => x.id === "qa"));
    else if (k === "d" || k === "D") {
      const demo = slides.findIndex((x) => x.id === "demo");
      if (demo >= 0) go(demo);
    }
    else if (k === "?" || k === "h" || k === "H") $("#help").classList.toggle("on");
    else if (k === "Escape") {
      over.classList.remove("on");
      $("#help").classList.remove("on");
      $("#black").classList.remove("on");
    }
  });

  let tx0 = null;
  addEventListener("touchstart", (e) => (tx0 = e.touches[0].clientX), { passive: true });
  addEventListener("touchend", (e) => {
    if (tx0 === null) return;
    const dx = e.changedTouches[0].clientX - tx0;
    if (Math.abs(dx) > 50) dx < 0 ? next() : prev();
    tx0 = null;
  });
  stage.addEventListener("click", (e) => {
    if (e.target.closest("a,button,.btn")) return;
    e.clientX < innerWidth * 0.18 ? prev() : next();
  });

  hooks.score = (() => {
    let groups = [1];
    const draw = (s) => {
      const sim = $(".sim", s);
      sim.innerHTML = groups
        .map((n, g) => `<div class="grp"><span>group ${String.fromCharCode(65 + g)}</span>${Array.from({ length: n }, (_, i) => `<div class="cl${i === n - 1 ? " top" : ""}"></div>`).join("")}</div>`)
        .join("");
      const claims = groups.reduce((a, b) => a + b, 0);
      const S = 100 * (1 - Math.exp(-groups.length / 2));
      $("#sS", s).textContent = S.toFixed(1);
      $("#sC", s).textContent = claims;
      $("#sG", s).textContent = groups.length;
      $(".meter i", s).style.width = `${S}%`;
      const tier = $("#sT", s);
      if (tier) tier.textContent = groups.length >= 2 && S >= 40 ? "Corroborés" : groups.length >= 2 ? "Plusieurs signalements" : "Un signalement";
    };
    const act = (s, k) => {
      if (k === "a" || k === "A") {
        if (groups[groups.length - 1] < 6) groups[groups.length - 1] += 1;
      } else if (k === "g" || k === "G") {
        if (groups.length < 7) groups.push(1);
      } else if (k === "r" || k === "R") groups = [1];
      else return false;
      draw(s);
      return true;
    };
    return {
      enter: (s) => {
        groups = [1];
        draw(s);
        $$(".btn", s).forEach((b) => (b.onclick = () => act(s, b.dataset.k)));
      },
      key: act,
    };
  })();

  hooks.ai = (() => {
    let timer = null;
    return {
      enter: (s) => {
        const list = $$(".tick i", s);
        list.forEach((x) => x.classList.remove("on"));
        let i = 0;
        clearInterval(timer);
        timer = setInterval(() => {
          if (i >= list.length) return clearInterval(timer);
          list[i].classList.add("on");
          i += 1;
        }, 170);
      },
      leave: () => clearInterval(timer),
    };
  })();

  hooks.tests = {
    enter: (s) => {
      const c = $("#dots", s);
      const ctx = c.getContext("2d");
      const W = (c.width = c.clientWidth * 2);
      const H = (c.height = c.clientHeight * 2);
      const parts = [
        [3678, "#e70013"],
        [2703, "#5aa9ff"],
        [448, "#f5b83d"],
        [993, "#3ddc97"],
      ];
      const total = 7822;
      const cols = Math.ceil(Math.sqrt((total * W) / H));
      const cell = W / cols;
      const colour = [];
      parts.forEach(([n, col]) => {
        for (let i = 0; i < n; i += 1) colour.push(col);
      });
      let drawn = 0;
      ctx.clearRect(0, 0, W, H);
      const tick = () => {
        if (!s.classList.contains("active")) return;
        const add = 190;
        for (let i = drawn; i < Math.min(total, drawn + add); i += 1) {
          ctx.fillStyle = colour[i];
          ctx.beginPath();
          ctx.arc((i % cols) * cell + cell / 2, Math.floor(i / cols) * cell + cell / 2, cell * 0.3, 0, 6.3);
          ctx.fill();
        }
        drawn += add;
        if (drawn < total) requestAnimationFrame(tick);
      };
      setTimeout(tick, 450);
    },
  };

  hooks.donut = {
    enter: (s) => {
      $$(".donut circle[data-v]", s).forEach((c) => {
        c.style.strokeDashoffset = c.dataset.len;
        requestAnimationFrame(() => setTimeout(() => (c.style.strokeDashoffset = c.dataset.len - c.dataset.v), 350));
      });
    },
  };

  hooks.type = (() => {
    let id = null;
    return {
      enter: (s) => {
        const el = $("[data-type]", s);
        const warn = $(".typed-warn", s);
        const text = el.dataset.type;
        el.textContent = "";
        warn.style.opacity = 0;
        let i = 0;
        clearInterval(id);
        id = setInterval(() => {
          el.textContent = text.slice(0, i);
          i += 1;
          if (i > text.length) {
            clearInterval(id);
            warn.style.opacity = 1;
          }
        }, 55);
      },
      leave: () => clearInterval(id),
    };
  })();

  hooks.ucd = (() => {
    const build = (s) => {
      const root = $(".ucd", s);
      const svg = $(".ucl", root);
      const R = root.getBoundingClientRect();
      const k = R.width / root.offsetWidth;
      const box = (el) => {
        const b = el.getBoundingClientRect();
        return { l: (b.left - R.left) / k, r: (b.right - R.left) / k, cy: (b.top + b.height / 2 - R.top) / k };
      };
      const curve = (x1, y1, x2, y2) => `M${x1} ${y1} C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}`;
      svg.setAttribute("viewBox", `0 0 ${root.offsetWidth} ${root.offsetHeight}`);
      const uid = `m${slides.indexOf(s)}`;
      let h =
        `<defs><marker id="${uid}t" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="15" markerHeight="15" orient="auto"><path d="M1 1 L11 6 L1 11 Z" fill="var(--bg)" stroke="context-stroke" stroke-width="1.4"/></marker><marker id="${uid}a" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="context-stroke"/></marker></defs>`;
      const band = (key) => $(`.band[data-a="${key}"]`, root);
      $$(".act:not(.ext)", root).forEach((a) => {
        const A = box(a);
        const key = a.dataset.a;
        const B = box(band(key));
        h += `<path class="ln" data-a="${key}" style="--c:var(--c-${key})" d="${curve(A.r, A.cy, B.l, B.cy)}"/>`;
        if (a.dataset.isa) {
          const P = box($(`.act[data-a="${a.dataset.isa}"]`, root));
          const x = A.l - 36 - (+a.dataset.lane || 0) * 20;
          h += `<path class="ln gen" data-a="${key}" marker-end="url(#${uid}t)" d="M${A.l} ${A.cy} C${x} ${A.cy} ${x} ${P.cy} ${P.l} ${P.cy}"/>`;
        }
      });
      $$(".band", root).forEach((b) => {
        const B = box(b);
        (b.dataset.inc || "").split(" ").filter(Boolean).forEach((id, i) => {
          const T = box($(`.shared [data-id="${id}"]`, root));
          h += `<path class="ln inc x" data-a="${b.dataset.a}" marker-end="url(#${uid}a)" d="${curve(B.r, B.cy + (i ? 10 : -10), T.l - 4, T.cy)}"/>`;
        });
      });
      $$(".act.ext", root).forEach((e) => {
        const E = box(e);
        (e.dataset.to || "").split(" ").filter(Boolean).forEach((t) => {
          const pill = $(`.ucp[data-ext~="${e.dataset.a}"]`, band(t));
          h += `<path class="ln x" data-a="ext" style="--c:var(--c-ext)" d="${curve(E.l, E.cy, box(band(t)).r, box(pill).cy)}"/>`;
        });
        if (e.dataset.toid) {
          const T = box($(`.shared [data-id="${e.dataset.toid}"]`, root));
          h += `<path class="ln x" data-a="ext" style="--c:var(--c-ext)" d="${curve(E.l, E.cy, T.r, T.cy)}"/>`;
        }
      });
      svg.innerHTML = h;
      $$(".ln", svg).forEach((p, i) => {
        if (p.classList.contains("inc")) return setTimeout(() => p.classList.add("in"), 700 + i * 40);
        const len = p.getTotalLength();
        p.style.strokeDasharray = len;
        p.style.strokeDashoffset = len;
        p.style.transitionDelay = `${i * 45}ms`;
        requestAnimationFrame(() => requestAnimationFrame(() => (p.style.strokeDashoffset = 0)));
      });
    };
    const step = (s) => {
      const root = $(".ucd", s);
      const cur = $$(".fx", s).filter((f) => f.classList.contains("on")).pop();
      const who = cur ? cur.dataset.who : "";
      const all = !who || who === "all";
      $$("[data-a]", root).forEach((el) => {
        const a = el.dataset.a;
        let lit = all || a === who;
        if (who === "ext") lit = a === "ext" || el.classList.contains("x") || el.classList.contains("ext") || (el.classList.contains("band") && !!$("[data-ext]", el));
        el.classList.toggle("dim", !lit);
        el.classList.toggle("lit", !all && lit && who !== "ext" && !el.classList.contains("ln"));
      });
      $$(".band .ucp", root).forEach((p) => {
        p.classList.toggle("dim", who === "ext" && !p.dataset.ext);
        p.classList.toggle("hot", who === "ext" && !!p.dataset.ext);
      });
      $$(".shared .ucp", root).forEach((p) => p.classList.toggle("hot", who === "ext" || who === "all"));
      const cap = $(".plain span", s);
      cap.textContent = cur ? cur.dataset.cap : cap.dataset.cap0;
    };
    let t = null;
    return {
      enter: (s) => {
        $(".ucl", s).innerHTML = "";
        clearTimeout(t);
        t = setTimeout(() => {
          if (s.classList.contains("active")) build(s);
          step(s);
        }, 1050);
      },
      step,
      leave: () => clearTimeout(t),
    };
  })();

  const crumbs = $("#crumbs");
  const partNames = [...new Set(slides.map((s) => s.dataset.part).filter((p) => /^\d/.test(p)))];
  crumbs.innerHTML = partNames.map((p) => `<span>${p}</span>`).join("");
  const markCrumbs = () => {
    const part = slides[idx].dataset.part;
    const at = partNames.indexOf(part);
    crumbs.classList.toggle("off", at === -1);
    [...crumbs.children].forEach((c, i) => {
      c.classList.toggle("cur", i === at);
      c.classList.toggle("was", at !== -1 && i < at);
    });
  };

  const fx = $("#fx");
  const g = fx.getContext("2d");
  let pts = [];
  const seed = () => {
    fx.width = innerWidth;
    fx.height = innerHeight;
    pts = Array.from({ length: Math.round((innerWidth * innerHeight) / 26000) }, () => ({
      x: Math.random() * fx.width,
      y: Math.random() * fx.height,
      vx: (Math.random() - 0.5) * 0.22,
      vy: (Math.random() - 0.5) * 0.22,
      r: Math.random() < 0.08,
    }));
  };
  addEventListener("resize", seed);
  seed();
  const loop = () => {
    const light = document.documentElement.classList.contains("light");
    g.clearRect(0, 0, fx.width, fx.height);
    for (const p of pts) {
      p.x += p.vx;
      p.y += p.vy;
      if (p.x < 0 || p.x > fx.width) p.vx *= -1;
      if (p.y < 0 || p.y > fx.height) p.vy *= -1;
    }
    for (let i = 0; i < pts.length; i += 1) {
      const a = pts[i];
      for (let j = i + 1; j < pts.length; j += 1) {
        const b = pts[j];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < 150) {
          g.strokeStyle = a.r || b.r ? `rgba(231,0,19,${0.28 * (1 - d / 150)})` : light ? `rgba(60,70,90,${0.16 * (1 - d / 150)})` : `rgba(140,155,180,${0.13 * (1 - d / 150)})`;
          g.beginPath();
          g.moveTo(a.x, a.y);
          g.lineTo(b.x, b.y);
          g.stroke();
        }
      }
      g.fillStyle = a.r ? "rgba(231,0,19,.9)" : light ? "rgba(60,70,90,.45)" : "rgba(160,175,200,.5)";
      g.beginPath();
      g.arc(a.x, a.y, a.r ? 2.4 : 1.5, 0, 6.3);
      g.fill();
    }
    requestAnimationFrame(loop);
  };
  if (!matchMedia("print").matches) loop();

  const ctl = document.createElement("div");
  ctl.id = "ctl";
  [["ArrowLeft", "‹", "Back"], ["ArrowRight", "›", "Next"], ["o", "▦", "All slides"], ["l", "◐", "Light / dark"], ["n", "✎", "What to say"], ["p", "●", "Red pointer"], ["f", "⛶", "Full screen"]].forEach(([key, sign, title]) => {
    const b = document.createElement("button");
    b.textContent = sign;
    b.title = title;
    b.onclick = () => {
      dispatchEvent(new KeyboardEvent("keydown", { key }));
      b.blur();
    };
    ctl.appendChild(b);
  });
  document.body.appendChild(ctl);
  const laser = document.createElement("div");
  laser.id = "laser";
  document.body.appendChild(laser);
  const sweep = document.createElement("div");
  sweep.id = "sweep";
  document.body.appendChild(sweep);
  addEventListener("mousemove", (e) => {
    laser.style.transform = `translate(${e.clientX}px,${e.clientY}px)`;
  });
  let idle = 0;
  addEventListener("mousemove", () => {
    ctl.classList.add("on");
    clearTimeout(idle);
    idle = setTimeout(() => ctl.classList.remove("on"), 2600);
  });

  const start = parseInt(location.hash.slice(1), 10);
  go(Number.isFinite(start) ? start - 1 : 0);
})();
