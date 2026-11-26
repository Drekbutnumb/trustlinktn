(() => {
  const stage = document.getElementById("stage");
  if (!stage) return;
  const slides = [...stage.querySelectorAll(":scope > section.slide")];
  if (!slides.length) return;
  const mq = matchMedia("(prefers-reduced-motion: reduce)");
  const reduced = () => mq.matches;

  const REST = { x: 1756, y: 96, w: 64, h: 86 };
  const CAPS = {
    taken: "Amira’s photo",
    missing: "no proof",
    attached: "attached to the claim",
    travelling: "on its way",
    fingerprinted: "photo fingerprint",
    weighed: "weighed",
    read: "read by the machine",
    masked: "masked copy",
    tested: "tested",
    stamped: "a fact",
  };
  const BOXES = [
    [8, 6, 42, 9],
    [56, 6, 34, 9],
    [14, 40, 30, 12],
    [50, 58, 40, 10],
    [8, 80, 56, 10],
  ];
  const SUITES = [
    [3678, "var(--red)"],
    [2703, "var(--blue)"],
    [448, "var(--amber)"],
    [993, "var(--mint)"],
  ];
  const DOTS = 64;

  const ring = (() => {
    const total = SUITES.reduce((a, [n]) => a + n, 0);
    const cols = [];
    let acc = 0;
    SUITES.forEach(([n, c], i) => {
      const end = i === SUITES.length - 1 ? DOTS : Math.round(((acc + n) / total) * DOTS);
      for (let k = cols.length; k < end; k += 1) cols.push(c);
      acc += n;
    });
    return cols
      .map((c, i) => {
        const a = (i / DOTS) * Math.PI * 2 - Math.PI / 2;
        const x = (50 + 45 * Math.cos(a)).toFixed(2);
        const y = (50 + 45 * Math.sin(a)).toFixed(2);
        return `<circle cx="${x}" cy="${y}" r="2.3" style="fill:${c};--k:${i}"/>`;
      })
      .join("");
  })();

  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const bits = Array.from({ length: 48 }, () => `<b>${rnd() > 0.5 ? 1 : 0}</b>`).join("");
  const order = Array.from({ length: 48 }, (_, i) => i).sort(() => rnd() - 0.5);

  const tok = document.createElement("div");
  tok.id = "tk-token";
  tok.className = "tk-off tk-s-rest";
  tok.setAttribute("aria-hidden", "true");
  tok.innerHTML = `<svg width="0" height="0" style="position:absolute"><filter id="tk-ink" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3.2" xChannelSelector="R" yChannelSelector="G" result="d"/><feComposite in="d" in2="n" operator="out" result="o"/><feBlend in="d" in2="d"/></filter></svg>
<div class="tk-box">
<div class="tk-fx tk-trail"><i style="--k:0"></i><i style="--k:1"></i><i style="--k:2"></i><i style="--k:3"></i></div>
<svg class="tk-fx tk-ring" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid meet"><g>${ring}</g></svg>
<div class="tk-ph">
<img class="tk-img" src="assets/story/robe_rayee.jpg" alt="">
<div class="tk-fx tk-boxes">${BOXES.map(([l, t, w, h], k) => `<i style="left:${l}%;top:${t}%;width:${w}%;height:${h}%;--k:${k}"></i>`).join("")}</div>
<div class="tk-fx tk-bits">${bits}</div>
<div class="tk-fx tk-scan"></div>
<div class="tk-fx tk-mask"><span>masqué</span></div>
<div class="tk-fx tk-none"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M4 4l16 16"/></svg><span>no proof</span></div>
<div class="tk-fx tk-flash"></div>
<i class="tk-c tk-c1"></i><i class="tk-c tk-c2"></i><i class="tk-c tk-c3"></i><i class="tk-c tk-c4"></i>
</div>
<svg class="tk-fx tk-clip" viewBox="0 0 40 78"><path d="M12 30V14a8 8 0 0 1 16 0v44a12 12 0 0 1-24 0V22"/></svg>
<div class="tk-fx tk-tag"><svg viewBox="0 0 100 46" preserveAspectRatio="none"><path d="M-40 4 L50 44"/></svg><div><small>weight</small><b>1.00</b></div></div>
<div class="tk-fx tk-stamp"><div><b>Vérifié</b><small>par un modérateur</small></div></div>
</div>
<div class="tk-cap"></div>`;
  stage.appendChild(tok);

  const cap = tok.querySelector(".tk-cap");
  const tagNum = tok.querySelector(".tk-tag b");
  const bitEls = [...tok.querySelectorAll(".tk-bits b")];
  const dotEls = [...tok.querySelectorAll(".tk-ring circle")];
  const ph = tok.querySelector(".tk-ph");

  const pos = { x: REST.x, y: REST.y, w: REST.w, h: REST.h };
  const vel = { x: 0, y: 0, w: 0, h: 0 };
  let goal = { ...REST };
  let raf = 0;
  let last = 0;
  let shown = false;
  let curState = "";
  let curLabel = "";
  let timer = 0;

  const paint = () => {
    tok.style.transform = `translate3d(${pos.x.toFixed(2)}px,${pos.y.toFixed(2)}px,0)`;
    tok.style.width = `${Math.max(1, pos.w).toFixed(2)}px`;
    tok.style.height = `${Math.max(1, pos.h).toFixed(2)}px`;
  };

  const jump = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    Object.assign(pos, goal);
    Object.keys(vel).forEach((k) => (vel[k] = 0));
    paint();
  };

  const frame = (t) => {
    const dt = Math.min(0.032, (t - last) / 1000 || 0.016);
    last = t;
    let busy = false;
    const k = 150;
    const c = 21;
    Object.keys(pos).forEach((p) => {
      const a = -k * (pos[p] - goal[p]) - c * vel[p];
      vel[p] += a * dt;
      pos[p] += vel[p] * dt;
      if (Math.abs(pos[p] - goal[p]) > 0.3 || Math.abs(vel[p]) > 0.3) busy = true;
    });
    if (!busy) {
      Object.assign(pos, goal);
      raf = 0;
      paint();
      return;
    }
    paint();
    raf = requestAnimationFrame(frame);
  };

  const fly = () => {
    if (reduced()) return jump();
    if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  };

  const clearFx = () => {
    clearInterval(timer);
    timer = 0;
  };

  const runFx = (state) => {
    clearFx();
    const instant = reduced();
    if (state === "fingerprinted") {
      bitEls.forEach((b) => b.classList.toggle("on", instant));
      if (!instant) {
        let i = 0;
        timer = setInterval(() => {
          for (let n = 0; n < 3 && i < order.length; n += 1, i += 1) bitEls[order[i]].classList.add("on");
          if (i >= order.length) clearFx();
        }, 60);
      }
    }
    if (state === "tested") {
      dotEls.forEach((d) => d.classList.toggle("tk-on", instant));
      if (!instant) {
        let i = 0;
        timer = setInterval(() => {
          for (let n = 0; n < 2 && i < dotEls.length; n += 1, i += 1) dotEls[i].classList.add("tk-on");
          if (i >= dotEls.length) clearFx();
        }, 28);
      }
    }
  };

  const pick = (s) => {
    const n = +(s.dataset.cur || 0);
    const list = [...s.querySelectorAll(":scope > .tk-a[data-token]")];
    let best = null;
    list.forEach((a) => {
      const from = +(a.dataset.from || 0);
      if (from <= n && (!best || from >= +(best.dataset.from || 0))) best = a;
    });
    return best;
  };

  const update = () => {
    const s = slides.find((x) => x.classList.contains("active"));
    if (!s) return;
    const a = pick(s);
    let state;
    let label = "";
    if (a) {
      state = a.dataset.token;
      label = a.dataset.label || CAPS[state] || "";
      if (state !== "none") goal = { x: a.offsetLeft, y: a.offsetTop, w: a.offsetWidth, h: a.offsetHeight };
    } else if (s.classList.contains("s-div") || s.classList.contains("s-title")) {
      state = "none";
    } else {
      state = "rest";
      goal = { ...REST };
    }
    tok.classList.toggle("tk-reduce", reduced());
    if (state === "none") {
      tok.classList.add("tk-off");
      shown = false;
      clearFx();
      return;
    }
    const born = !shown;
    shown = true;
    tok.classList.remove("tk-off");
    if (born) jump();
    else fly();
    const changed = state !== curState;
    if (changed) {
      tok.classList.remove(`tk-s-${curState}`, "tk-go", "tk-bump");
      tok.classList.add(`tk-s-${state}`);
      void tok.offsetWidth;
      tok.classList.add("tk-go");
      runFx(state);
    }
    tok.style.setProperty("--tk-h", `${Math.max(0, goal.h - 38 - 20)}px`);
    if (label !== curLabel || changed) {
      if (state === "weighed") {
        const [num, text] = label.split("|");
        tagNum.textContent = num;
        cap.textContent = text || CAPS.weighed;
        if (!changed && !reduced()) {
          tok.classList.remove("tk-bump");
          void tok.offsetWidth;
          tok.classList.add("tk-bump");
        }
      } else cap.textContent = label;
    }
    curState = state;
    curLabel = label;
    ph.dataset.state = state;
  };

  let queued = 0;
  const queue = () => {
    if (queued) return;
    queued = requestAnimationFrame(() => {
      queued = 0;
      update();
    });
  };
  const mo = new MutationObserver(queue);
  slides.forEach((s) => mo.observe(s, { attributes: true, attributeFilter: ["class", "data-cur"] }));
  mq.addEventListener("change", queue);
  queue();
})();
