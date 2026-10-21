import { HEIGHT, MIN_LABEL_SECONDS, WIDTH } from "./roles-lib.mjs";

export const ASS_PER_PX = 1.33;
export const FONT_REGULAR = "Segoe UI";
export const FONT_SEMIBOLD = "Segoe UI Semibold";

export const LAYOUT = {
  web: {
    title: 30,
    line: 23,
    maxText: 1100,
    padX: 30,
    padY: 20,
    left: 40,
    bottom: 34,
    top: 92,
  },
  phone: {
    title: 32,
    line: 25,
    maxText: 540,
    padX: 30,
    padY: 22,
    left: 655,
    bottom: 0,
    top: 0,
    canvas: "0xE4E6EA",
    phone: { x: 145, y: 20, w: 397, h: 860 },
  },
  badge: { size: 14, spacing: 1.6, padX: 14, height: 24, x: 12, y: 3 },
  accent: 8,
  gap: 5,
  fadeIn: 0.18,
  fadeOut: 0.16,
};

const RED = "&H1300E7&";
const INK = "&H181411&";
const WHITE = "&HFFFFFF&";
const SOFT = "&HE0DAD6&";

const words = (s) => s.trim().split(/\s+/).filter(Boolean).length;

export async function createMeasurer(browser) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.setContent("<canvas id=c></canvas>");
  const measure = (text, weight, px) =>
    page.evaluate(
      ([t, w, p]) => {
        const ctx = document.getElementById("c").getContext("2d");
        ctx.font = `${w} ${p}px "Segoe UI"`;
        return ctx.measureText(t).width;
      },
      [text, weight, px],
    );
  return { measure, close: () => context.close() };
}

export async function wrap(measure, text, weight, px, maxWidth) {
  const parts = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = "";
  for (const w of parts) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && (await measure(next, weight, px)) > maxWidth) {
      lines.push(cur);
      cur = w;
    } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}

export function timeMapper(lapses) {
  const sorted = [...lapses].sort((a, b) => a.from - b.from);
  return (t) => {
    let saved = 0;
    for (const l of sorted) {
      const gain = 1 - 1 / l.factor;
      if (t >= l.to) saved += (l.to - l.from) * gain;
      else if (t > l.from) saved += (t - l.from) * gain;
    }
    return t - saved;
  };
}

export function scheduleLabels(
  labels,
  duration,
  cards = [],
  { gap = 0.2, lead = 0.4, tail = 0.45 } = {},
) {
  const warnings = [];
  const sorted = [...labels].sort((a, b) => a.t - b.t);
  const starts = [];
  sorted.forEach((l, i) => {
    let start = Math.max(l.t, i === 0 ? lead : starts[i - 1] + MIN_LABEL_SECONDS + gap);
    for (const c of cards) if (start >= c.from - 0.05 && start < c.to) start = c.to + 0.3;
    starts.push(start);
  });
  const out = [];
  sorted.forEach((l, i) => {
    const want = Math.min(
      7,
      Math.max(MIN_LABEL_SECONDS, 1.2 + (words(l.title) + words(l.text)) / 4.2),
    );
    const nextStart = i + 1 < sorted.length ? starts[i + 1] : Infinity;
    let start = starts[i];
    let end = Math.min(start + want, nextStart - gap);
    if (nextStart - gap - end < 1) end = nextStart - gap;
    end = Math.min(end, duration - tail);
    for (const c of cards) if (start < c.from && end > c.from - 0.1) end = c.from - 0.1;
    if (end - start < MIN_LABEL_SECONDS - 0.001) {
      const prevEnd = out.length ? out[out.length - 1].end + gap : lead;
      const shifted = Math.max(prevEnd, Math.min(start, duration - tail - MIN_LABEL_SECONDS));
      if (shifted < start && shifted + MIN_LABEL_SECONDS <= duration - tail) {
        start = shifted;
        end = start + MIN_LABEL_SECONDS;
      }
    }
    if (end - start < MIN_LABEL_SECONDS - 0.05)
      warnings.push(
        `label "${l.title}" shows ${(end - start).toFixed(1)} s only (asked at ${l.t.toFixed(1)} s of ${duration.toFixed(1)} s): ask for it earlier`,
      );
    out.push({ ...l, start, end });
  });
  return { labels: out, warnings };
}

export function badgeSpans(roles, duration, cards) {
  const sorted = [...roles].sort((a, b) => a.t - b.t);
  const spans = [];
  sorted.forEach((r, i) => {
    if (!r.role) return;
    const from = r.t;
    const to = i + 1 < sorted.length ? sorted[i + 1].t : duration;
    let pieces = [[from, to]];
    for (const c of cards) {
      const next = [];
      for (const [a, b] of pieces) {
        if (c.to <= a || c.from >= b) next.push([a, b]);
        else {
          if (c.from > a) next.push([a, c.from]);
          if (c.to < b) next.push([c.to, b]);
        }
      }
      pieces = next;
    }
    for (const [a, b] of pieces) if (b - a > 0.1) spans.push({ role: r.role, from: a, to: b });
  });
  return spans;
}

const ts = (sec) => {
  const t = Math.max(0, sec);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const s = t - h * 3600 - m * 60;
  return `${h}:${String(m).padStart(2, "0")}:${s.toFixed(2).padStart(5, "0")}`;
};

const esc = (s) => s.replace(/\\/g, "\\\\").replace(/\{/g, "(").replace(/\}/g, ")");
const fs = (px) => Math.round(px * ASS_PER_PX);

function rightRound(w, h, r) {
  return `m 0 0 l ${w - r} 0 b ${w} 0 ${w} 0 ${w} ${r} l ${w} ${h - r} b ${w} ${h} ${w} ${h} ${w - r} ${h} l 0 ${h} l 0 0`;
}

function roundRect(w, h, r) {
  return `m ${r} 0 l ${w - r} 0 b ${w} 0 ${w} 0 ${w} ${r} l ${w} ${h - r} b ${w} ${h} ${w} ${h} ${w - r} ${h} l ${r} ${h} b 0 ${h} 0 ${h} 0 ${h - r} l 0 ${r} b 0 0 0 0 ${r} 0`;
}

export async function buildAss({ mode, labels, roles, cards, duration, measure }) {
  const L = mode === "phone" ? LAYOUT.phone : LAYOUT.web;
  const sched = scheduleLabels(labels, duration, cards);
  const lines = [];
  const fade = `\\fad(${Math.round(LAYOUT.fadeIn * 1000)},${Math.round(LAYOUT.fadeOut * 1000)})`;

  for (const l of sched.labels) {
    const titleLines = await wrap(measure, l.title, 600, L.title, L.maxText);
    const textLines = await wrap(measure, l.text, 400, L.line, L.maxText);
    let widest = 0;
    for (const t of titleLines) widest = Math.max(widest, await measure(t, 600, L.title));
    for (const t of textLines) widest = Math.max(widest, await measure(t, 400, L.line));
    const titleH = fs(L.title) * titleLines.length;
    const lineH = fs(L.line) * textLines.length;
    const boxW = Math.round(LAYOUT.accent + L.padX * 2 + widest + 8);
    const boxH = Math.round(L.padY * 2 + titleH + LAYOUT.gap + lineH);
    const x = L.left;
    let y;
    if (mode === "phone") y = Math.round((HEIGHT - boxH) / 2);
    else if (l.at === "top") y = L.top;
    else y = HEIGHT - L.bottom - boxH;
    const a = ts(l.start);
    const b = ts(l.end);
    lines.push(
      `Dialogue: 0,${a},${b},Box,,0,0,0,,{\\an7\\pos(${x},${y})${fade}\\bord0\\shad0\\1c${RED}\\p1}${roundRect(boxW, boxH, 16)}{\\p0}`,
      `Dialogue: 1,${a},${b},Box,,0,0,0,,{\\an7\\pos(${x + LAYOUT.accent},${y})${fade}\\bord0\\shad0\\1c${INK}\\1a&H14&\\p1}${rightRound(boxW - LAYOUT.accent, boxH, 16)}{\\p0}`,
      `Dialogue: 2,${a},${b},Title,,0,0,0,,{\\an7\\pos(${x + LAYOUT.accent + L.padX},${y + L.padY})${fade}\\fs${fs(L.title)}\\1c${WHITE}}${titleLines.map(esc).join("\\N")}`,
      `Dialogue: 2,${a},${b},Line,,0,0,0,,{\\an7\\pos(${x + LAYOUT.accent + L.padX},${y + L.padY + titleH + LAYOUT.gap})${fade}\\fs${fs(L.line)}\\1c${SOFT}}${textLines.map(esc).join("\\N")}`,
    );
  }

  const B = LAYOUT.badge;
  for (const span of badgeSpans(roles, duration, cards)) {
    const textW = (await measure(span.role, 600, B.size)) + B.spacing * span.role.length;
    const w = Math.round(textW + B.padX * 2);
    const a = ts(span.from);
    const b = ts(span.to);
    const cx = B.x + w / 2;
    const cy = B.y + B.height / 2;
    lines.push(
      `Dialogue: 3,${a},${b},Box,,0,0,0,,{\\an7\\pos(${B.x},${B.y})\\fad(200,0)\\bord2\\shad0\\1c${WHITE}\\3c${RED}\\p1}${roundRect(w, B.height, B.height / 2)}{\\p0}`,
      `Dialogue: 4,${a},${b},Badge,,0,0,0,,{\\an5\\pos(${cx.toFixed(1)},${(cy + 1).toFixed(1)})\\fad(200,0)\\fs${fs(B.size)}\\fsp${B.spacing}\\1c${RED}}${esc(span.role)}`,
    );
  }

  const style = (name, font, size) =>
    `Style: ${name},${font},${size},&H00FFFFFF,&H00FFFFFF,&H00000000,&H00000000,0,0,0,0,100,100,0,0,1,0,0,7,0,0,0,1`;
  const ass = [
    "[Script Info]",
    "ScriptType: v4.00+",
    `PlayResX: ${WIDTH}`,
    `PlayResY: ${HEIGHT}`,
    "WrapStyle: 2",
    "ScaledBorderAndShadow: yes",
    "",
    "[V4+ Styles]",
    "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
    style("Box", FONT_REGULAR, 20),
    style("Title", FONT_SEMIBOLD, fs(L.title)),
    style("Line", FONT_REGULAR, fs(L.line)),
    style("Badge", FONT_SEMIBOLD, fs(B.size)),
    "",
    "[Events]",
    "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ...lines,
    "",
  ].join("\n");
  return { ass, scheduled: sched.labels, warnings: sched.warnings };
}
