window.Fig = (() => {
  const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const fmt = (n) => Number(n).toLocaleString("en-US");
  const r = (v) => Math.round(v * 10) / 10;
  const attr = (o) => Object.entries(o || {}).map(([k, v]) => ` ${k}="${esc(v)}"`).join("");
  const text = (x, y, s, cls, o) => `<text x="${r(x)}" y="${r(y)}"${cls ? ` class="${cls}"` : ""}${attr(o)}>${esc(s)}</text>`;
  const rect = (x, y, w, h, cls, o) => `<rect x="${r(x)}" y="${r(y)}" width="${r(Math.max(0, w))}" height="${r(Math.max(0, h))}"${cls ? ` class="${cls}"` : ""}${attr(o)}/>`;
  const line = (x1, y1, x2, y2, cls, o) => `<line x1="${r(x1)}" y1="${r(y1)}" x2="${r(x2)}" y2="${r(y2)}"${cls ? ` class="${cls}"` : ""}${attr(o)}/>`;
  const circle = (cx, cy, rad, cls, o) => `<circle cx="${r(cx)}" cy="${r(cy)}" r="${r(rad)}"${cls ? ` class="${cls}"` : ""}${attr(o)}/>`;
  const path = (d, cls, o) => `<path d="${d}"${cls ? ` class="${cls}"` : ""}${attr(o)}/>`;
  const scale = (d0, d1, p0, p1) => (v) => p0 + ((v - d0) / (d1 - d0)) * (p1 - p0);
  const arrow = (x1, y1, x2, y2, cls, size) => {
    const s = size || 10;
    const a = Math.atan2(y2 - y1, x2 - x1);
    const bx = x2 - Math.cos(a) * s;
    const by = y2 - Math.sin(a) * s;
    const p1 = `${r(bx + Math.sin(a) * s * 0.55)},${r(by - Math.cos(a) * s * 0.55)}`;
    const p2 = `${r(bx - Math.sin(a) * s * 0.55)},${r(by + Math.cos(a) * s * 0.55)}`;
    return `${line(x1, y1, bx, by, `wire${cls ? " " + cls : ""}`)}<polygon points="${r(x2)},${r(y2)} ${p1} ${p2}" class="arrow${cls ? " " + cls : ""}"/>`;
  };
  return { esc, fmt, r, text, rect, line, circle, path, scale, arrow };
})();
