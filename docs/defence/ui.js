(() => {
  const W = 1920;
  const GLYPHS = "ABCDEF0123456789#%&*+=<>/";
  const reduceMQ = matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const easeOut = (p) => 1 - Math.pow(1 - p, 3);
  const fmt = (n) => Math.round(n).toLocaleString("en-US");
  const reduced = (opts) => !!(opts && opts.reduce) || reduceMQ.matches;

  function token() {
    return { ok: true, stops: [] };
  }

  function cancel(tok) {
    if (!tok || !tok.ok) return;
    tok.ok = false;
    tok.stops.splice(0).forEach((f) => { try { f(); } catch { return; } });
  }

  function wait(ms, tok) {
    return new Promise((resolve) => {
      if (tok && !tok.ok) { resolve(false); return; }
      const t = setTimeout(() => resolve(tok ? tok.ok : true), ms);
      if (tok) tok.stops.push(() => { clearTimeout(t); resolve(false); });
    });
  }

  function frames(dur, step, tok) {
    return new Promise((resolve) => {
      if (tok && !tok.ok) { resolve(false); return; }
      let raf = 0;
      let t0 = null;
      const tick = (t) => {
        if (tok && !tok.ok) { resolve(false); return; }
        if (t0 === null) t0 = t;
        const p = clamp((t - t0) / dur, 0, 1);
        step(p);
        if (p < 1) raf = requestAnimationFrame(tick); else resolve(true);
      };
      raf = requestAnimationFrame(tick);
      if (tok) tok.stops.push(() => { cancelAnimationFrame(raf); resolve(false); });
    });
  }

  function caretOf(el, make) {
    const n = el.nextElementSibling;
    if (n && n.classList.contains("ui-caret")) return n;
    if (!make) return null;
    const c = document.createElement("i");
    c.className = "ui-caret";
    el.after(c);
    return c;
  }

  async function type(el, opts = {}) {
    const text = el.dataset.text ?? (el.dataset.text = el.textContent);
    const tok = opts.tok;
    const caret = opts.caret ? caretOf(el, true) : caretOf(el, false);
    if (caret && opts.caret) caret.hidden = false;
    if (reduced(opts)) { el.textContent = text; return true; }
    if (opts.delay && !(await wait(opts.delay, tok))) return false;
    const cps = opts.cps || 22;
    const chars = [...text];
    el.textContent = "";
    for (let i = 0; i < chars.length; i += 1) {
      if (!(await wait(1000 / cps, tok))) return false;
      el.textContent = chars.slice(0, i + 1).join("");
    }
    return true;
  }

  async function log(el, lines, opts = {}) {
    const tok = opts.tok;
    let spans;
    if (Array.isArray(lines)) {
      spans = lines.map((t) => { const s = document.createElement("span"); s.textContent = t; el.appendChild(s); return s; });
    } else {
      spans = [...el.children].filter((s) => !s.classList.contains("on"));
      if (typeof lines === "number") spans = spans.slice(0, lines);
    }
    if (reduced(opts)) { spans.forEach((s) => s.classList.add("on")); return true; }
    for (let i = 0; i < spans.length; i += 1) {
      if (i && !(await wait(opts.every || 520, tok))) return false;
      spans[i].classList.add("on");
      if (opts.each) opts.each(spans[i], i);
    }
    return wait(opts.every || 520, tok);
  }

  async function mask(el, opts = {}) {
    const list = el instanceof Element ? [el] : [...el];
    if (reduced(opts)) { list.forEach((m) => m.classList.add("is-on")); return true; }
    for (let i = 0; i < list.length; i += 1) {
      if (i && !(await wait(opts.stagger || 160, opts.tok))) return false;
      list[i].classList.add("is-on");
    }
    return wait(460, opts.tok);
  }

  async function count(el, to, opts = {}) {
    const text = opts.format || fmt;
    if (reduced(opts)) { el.textContent = text(to); return true; }
    const from = opts.from || 0;
    const ok = await frames(opts.ms || 900, (p) => { el.textContent = text(from + (to - from) * easeOut(p)); }, opts.tok);
    if (!ok) el.textContent = text(to);
    return ok;
  }

  async function decode(el, text, opts = {}) {
    const final = text ?? el.dataset.text ?? el.textContent;
    el.dataset.text = final;
    if (reduced(opts)) { el.textContent = final; return true; }
    const chars = [...final];
    const dur = opts.ms || Math.min(1000, 280 + chars.length * 42);
    let last = -100;
    const ok = await frames(dur, (p) => {
      if (p >= 1) { el.textContent = final; return; }
      const now = performance.now();
      if (now - last < 45) return;
      last = now;
      const n = Math.floor(p * chars.length);
      el.textContent = chars.map((c, i) => (i < n || c === " " || c === "·" ? c : GLYPHS[(Math.random() * GLYPHS.length) | 0])).join("");
    }, opts.tok);
    if (!ok) el.textContent = final;
    return ok;
  }

  function cursor(slide) {
    if (slide._cursor) return slide._cursor;
    const el = document.createElement("i");
    el.className = "ui-cursor";
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = '<svg viewBox="0 0 36 40"><path d="M5 3v28l7-6.5 4.8 11 5-2.2-4.8-10.6H27z"/></svg>';
    slide.appendChild(el);
    const scale = () => {
      const st = slide.closest(".stage") || slide.parentElement;
      return (st ? st.getBoundingClientRect().width : 0) / W || 1;
    };
    const point = (target) => {
      if (!target) return null;
      if (target.x !== undefined) return target;
      const s = scale();
      const a = target.getBoundingClientRect();
      const b = slide.getBoundingClientRect();
      return { x: (a.left - b.left + a.width / 2) / s, y: (a.top - b.top + a.height / 2) / s };
    };
    const place = (p) => { el.style.transform = `translate(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px)`; };
    const api = {
      el,
      jump(target) {
        const p = point(target);
        if (!p) return api;
        el.style.transition = "none";
        place(p);
        void el.offsetWidth;
        el.style.transition = "";
        return api;
      },
      show() { el.classList.add("show"); return api; },
      hide() { el.classList.remove("show", "click"); return api; },
      async to(target, ms = 650, tok) {
        const p = point(target);
        if (!p) return tok ? tok.ok : true;
        el.style.transitionDuration = `${ms}ms, .3s`;
        place(p);
        return wait(ms + 40, tok);
      },
      async click(target, tok) {
        if (target && !(await api.to(target, 650, tok))) return false;
        el.classList.add("click");
        const ok = await wait(140, tok);
        el.classList.remove("click");
        if (!ok) return false;
        return wait(240, tok);
      },
    };
    slide._cursor = api;
    return api;
  }

  function seq(slide, phases) {
    const list = phases[0] ? [null, ...phases] : phases;
    const max = list.length - 1;
    let tok = token();
    let chain = Promise.resolve();
    let queued = 0;
    const settle = (i, on) => {
      const p = list[i];
      if (!p || !p.settle) return;
      try { p.settle(on); } catch (err) { console.error(err); }
    };
    const settleAll = (s) => {
      for (let i = max; i >= 1; i -= 1) if (i > s) settle(i, false);
      for (let i = 1; i <= max; i += 1) if (i <= s) settle(i, true);
    };
    const reset = () => { cancel(tok); tok = token(); chain = Promise.resolve(); };
    const hideCursor = () => { if (slide._cursor) slide._cursor.hide(); };
    const ctx = () => {
      const t = tok;
      return {
        slide,
        tok: t,
        reduce: reduceMQ.matches,
        alive: () => t.ok,
        wait: (ms) => wait(ms, t),
        type: (el, o) => type(el, { ...o, tok: t }),
        log: (el, l, o) => log(el, l, { ...o, tok: t }),
        mask: (el, o) => mask(el, { ...o, tok: t }),
        count: (el, to, o) => count(el, to, { ...o, tok: t }),
        decode: (el, text, o) => decode(el, text, { ...o, tok: t }),
        cursor: () => cursor(slide),
      };
    };
    const jumpTo = (s) => { reset(); settleAll(s); queued = s; hideCursor(); };
    slide.addEventListener("tl:step", (e) => {
      const d = e.detail || {};
      const s = clamp(d.step || 0, 0, max);
      if (d.mode === "instant") slide.classList.remove("enter");
      if (d.entered && s === 0) { jumpTo(0); return; }
      if (d.mode === "forward" && !d.reduce && !reduceMQ.matches) {
        for (let i = queued + 1; i <= s; i += 1) {
          const k = i;
          const t = tok;
          const c = ctx();
          chain = chain.then(async () => {
            if (!t.ok) return;
            const p = list[k];
            if (!p) return;
            try { if (p.play) await p.play(c); } catch (err) { console.error(err); }
            if (t.ok) settle(k, true);
          });
        }
        queued = Math.max(queued, s);
        return;
      }
      jumpTo(s);
    });
    slide.addEventListener("tl:final", () => jumpTo(max));
    slide.addEventListener("tl:leave", () => jumpTo(max));
    return { settle: settleAll, max };
  }

  window.TLUI = { type, log, mask, count, decode, cursor, seq, token, cancel, wait, frames, reduced: () => reduceMQ.matches };
})();
