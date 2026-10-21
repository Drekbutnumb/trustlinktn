(() => {
  const W = 1920;
  const H = 1080;
  const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "BR", "WBR"]);

  function visible(el) {
    try {
      return el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });
    } catch {
      const cs = getComputedStyle(el);
      return cs.display !== "none" && cs.visibility !== "hidden";
    }
  }

  function selectorOf(el, root) {
    const parts = [];
    let n = el;
    while (n && n !== root && n.nodeType === 1) {
      let s = n.tagName.toLowerCase();
      if (n.id) s += `#${n.id}`;
      else {
        const cls = [...n.classList].filter((c) => !["build", "on", "is-current", "is-in", "instant"].includes(c)).slice(0, 2);
        if (cls.length) s += `.${cls.join(".")}`;
        const p = n.parentElement;
        if (p) {
          const same = [...p.children].filter((x) => x.tagName === n.tagName);
          if (same.length > 1) s += `:nth-child(${[...p.children].indexOf(n) + 1})`;
        }
      }
      parts.unshift(s);
      n = n.parentElement;
    }
    let head = root.tagName.toLowerCase();
    if (root.id) head += `#${root.id}`;
    parts.unshift(head);
    return parts.join(" > ");
  }

  function snippet(el) {
    const t = (el.textContent || "").replace(/\s+/g, " ").trim();
    return t.length > 48 ? `${t.slice(0, 45)}…` : t;
  }

  function alpha(color) {
    const m = /rgba?\(([^)]+)\)/.exec(color || "");
    if (!m) return color && color !== "transparent" ? 1 : 0;
    const p = m[1].split(",").map((x) => parseFloat(x));
    return p.length > 3 ? p[3] : 1;
  }

  function DeckAudit(root, opts = {}) {
    const safe = opts.safe ?? 48;
    const tol = opts.tolerance ?? 1;
    const problems = [];
    const rootRect = root.getBoundingClientRect();
    const scale = rootRect.width / W || 1;
    const st = (r) => ({
      x: (r.left - rootRect.left) / scale,
      y: (r.top - rootRect.top) / scale,
      r: (r.right - rootRect.left) / scale,
      b: (r.bottom - rootRect.top) / scale,
      w: r.width / scale,
      h: r.height / scale,
    });
    const fmt = (v) => Math.round(v);
    const box = (r) => `${fmt(r.x)},${fmt(r.y)} ${fmt(r.w)}×${fmt(r.h)}`;
    const add = (el, problem, detail) => problems.push({ el, selector: el ? selectorOf(el, root) : "(deck)", problem, detail: detail || "" });
    const ignored = (el) => !!el.closest("[data-check-ignore]");
    const all = [root, ...root.querySelectorAll("*")].filter((el) => !SKIP.has(el.tagName) && !ignored(el) && visible(el));
    const isHtml = (el) => el instanceof HTMLElement;
    const hasText = (el) => [...el.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim());

    all.forEach((el) => {
      if (!isHtml(el) || (!el.clientWidth && !el.clientHeight)) return;
      const cs = getComputedStyle(el);
      const ox = cs.overflowX;
      const oy = cs.overflowY;
      const clipsX = /hidden|clip|scroll|auto/.test(ox);
      const clipsY = /hidden|clip|scroll|auto/.test(oy);
      const dx = el.scrollWidth - el.clientWidth;
      const dy = el.scrollHeight - el.clientHeight;
      if (clipsX && dx > tol) add(el, "content wider than its box (clipped)", `${dx}px too wide · overflow-x ${ox} · "${snippet(el)}"`);
      if (clipsY && dy > tol) add(el, "content taller than its box (clipped)", `${dy}px too tall · overflow-y ${oy} · "${snippet(el)}"`);
      if (cs.textOverflow === "ellipsis" && clipsX && dx > tol) add(el, "text shortened with an ellipsis", `"${snippet(el)}"`);
      const clamp = cs.webkitLineClamp;
      if (clamp && clamp !== "none" && dy > tol) add(el, "text cut by line-clamp", `${clamp} lines · "${snippet(el)}"`);
    });

    const textEls = all.filter((el) => el !== root && hasText(el));
    const frags = new Map();
    const runRects = (el) => {
      const out = [];
      el.childNodes.forEach((n) => {
        if (n.nodeType !== 3 || !n.nodeValue.trim()) return;
        const range = document.createRange();
        range.selectNodeContents(n);
        [...range.getClientRects()].forEach((r) => out.push(st(r)));
      });
      return out.filter((r) => r.w > 0 && r.h > 0);
    };
    textEls.forEach((el) => {
      const list = runRects(el);
      frags.set(el, list);
      if (!list.length) return;
      const u = list.reduce((m, r) => ({ x: Math.min(m.x, r.x), y: Math.min(m.y, r.y), r: Math.max(m.r, r.r), b: Math.max(m.b, r.b) }), { x: Infinity, y: Infinity, r: -Infinity, b: -Infinity });
      const outs = [];
      if (u.x < safe - tol) outs.push(`left ${fmt(u.x)} < ${safe}`);
      if (u.y < safe - tol) outs.push(`top ${fmt(u.y)} < ${safe}`);
      if (u.r > W - safe + tol) outs.push(`right ${fmt(u.r)} > ${W - safe}`);
      if (u.b > H - safe + tol) outs.push(`bottom ${fmt(u.b)} > ${H - safe}`);
      if (outs.length) add(el, u.x < -tol || u.y < -tol || u.r > W + tol || u.b > H + tol ? "text leaves the slide" : "text inside the 48px safe margin", `${outs.join(", ")} · "${snippet(el)}"`);
    });

    const overlapTol = 2;
    const hits = [];
    for (let i = 0; i < textEls.length; i += 1) {
      for (let j = i + 1; j < textEls.length; j += 1) {
        const a = textEls[i];
        const b = textEls[j];
        if (a.contains(b) || b.contains(a)) continue;
        const ra = frags.get(a);
        const rb = frags.get(b);
        let hit = null;
        for (const x of ra) {
          for (const y of rb) {
            const w = Math.min(x.r, y.r) - Math.max(x.x, y.x);
            const h = Math.min(x.b, y.b) - Math.max(x.y, y.y);
            if (w > overlapTol && h > overlapTol + 2) { hit = `${fmt(w)}×${fmt(h)}px`; break; }
          }
          if (hit) break;
        }
        if (hit) hits.push({ a, b, hit });
      }
    }
    hits.forEach((h) => {
      const nested = hits.some((o) => o !== h && ((o.a.contains(h.a) && o.b === h.b) || (o.b.contains(h.b) && o.a === h.a) || (o.a.contains(h.a) && o.b.contains(h.b)) || (o.a === h.b && o.b.contains(h.a)) || (o.b === h.a && o.a.contains(h.b))));
      if (!nested) add(h.a, "text overlaps other text", `${h.hit} with ${selectorOf(h.b, root)} · "${snippet(h.a)}" / "${snippet(h.b)}"`);
    });

    all.forEach((el) => {
      if (el.tagName !== "IMG") return;
      if (!el.complete || !el.naturalWidth) { add(el, "image not loaded", el.getAttribute("src") || "(no src)"); return; }
      const cs = getComputedStyle(el);
      if (cs.objectFit !== "fill" || !el.clientWidth || !el.clientHeight) return;
      const want = el.naturalWidth / el.naturalHeight;
      const got = el.clientWidth / el.clientHeight;
      const off = Math.abs(got / want - 1);
      if (off > 0.03) add(el, "image stretched off its ratio", `${(off * 100).toFixed(1)}% · box ${el.clientWidth}×${el.clientHeight} · image ${el.naturalWidth}×${el.naturalHeight}`);
    });

    all.forEach((el) => {
      if (el === root || !isHtml(el) || !el.clientWidth) return;
      const cs = getComputedStyle(el);
      const boxed = alpha(cs.backgroundColor) > 0 || ["Top", "Right", "Bottom", "Left"].some((s) => parseFloat(cs[`border${s}Width`]) > 0 && cs[`border${s}Style`] !== "none");
      if (!boxed) return;
      if (/hidden|clip|scroll|auto/.test(cs.overflowX) && /hidden|clip|scroll|auto/.test(cs.overflowY)) return;
      const b = st(el.getBoundingClientRect());
      const range = document.createRange();
      range.selectNodeContents(el);
      const rects = [...range.getClientRects()].map(st).filter((r) => r.w > 0 && r.h > 0);
      range.detach();
      let worst = null;
      rects.forEach((r) => {
        const over = Math.max(b.x - r.x, b.y - r.y, r.r - b.r, r.b - b.b);
        if (over > overlapTol && (!worst || over > worst)) worst = over;
      });
      if (worst !== null) add(el, "content leaves its box", `${fmt(worst)}px past the border · box ${box(b)} · "${snippet(el)}"`);
    });

    all.forEach((el) => {
      if (el.tagName !== "svg" || el.ownerSVGElement) return;
      const b = st(el.getBoundingClientRect());
      el.querySelectorAll("text").forEach((t) => {
        if (!visible(t) || ignored(t)) return;
        const r = st(t.getBoundingClientRect());
        if (!r.w || !r.h) return;
        const over = Math.max(b.x - r.x, b.y - r.y, r.r - b.r, r.b - b.b);
        if (over > tol) add(t, "SVG text outside the drawing", `${fmt(over)}px past the svg box · "${snippet(t)}"`);
      });
    });

    if (document.fonts) {
      const bad = [...document.fonts].filter((f) => f.status === "error");
      if (bad.length && !opts.skipFonts) add(null, "font failed to load", [...new Set(bad.map((f) => `${f.family} ${f.weight}`))].join(", "));
    }

    return problems;
  }

  window.DeckAudit = DeckAudit;
})();
