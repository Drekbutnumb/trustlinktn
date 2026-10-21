import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import { buildAss, createMeasurer, LAYOUT, timeMapper } from "./captions.mjs";
import {
  CLIPS,
  CLOSING_CARD,
  ENCODE,
  EXPECTED_IDS,
  FFMPEG,
  FILM,
  FPS,
  OPENING_CARD,
  OUT,
  PARTS,
  WORK,
  durationOf,
  launchBrowser,
  makeCardClip,
  partOfId,
  readClipMetas,
} from "./roles-lib.mjs";

export const CARD_SECONDS = { opening: 10, role: 4, closing: 8 };
export const DIP_SECONDS = 0.22;
export const FILM_RANGE = { min: 360, max: 480, target: 415 };

const mmss = (sec) => {
  const t = Math.round(sec);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};

function run(args, cwd) {
  const res = spawnSync(FFMPEG, ["-y", "-hide_banner", "-loglevel", "error", ...args], {
    encoding: "utf8",
    cwd,
  });
  if (res.status !== 0)
    throw new Error(`ffmpeg failed (${res.status}): ${res.stderr}\nargs: ${args.join(" ")}`);
}

export function speedPieces(lapses, rawDuration) {
  const sorted = [...lapses]
    .filter((l) => l.to - l.from > 0.4 && l.factor > 1)
    .sort((a, b) => a.from - b.from || b.to - a.to);
  const kept = [];
  let cursor = 0;
  for (const l of sorted) {
    if (l.from < cursor) continue;
    kept.push(l);
    cursor = l.to;
  }
  const pieces = [];
  cursor = 0;
  for (const l of kept) {
    if (l.from > cursor + 0.01) pieces.push({ from: cursor, to: l.from, factor: 1 });
    pieces.push({ from: l.from, to: Math.min(l.to, rawDuration), factor: l.factor });
    cursor = l.to;
  }
  if (cursor < rawDuration - 0.01) pieces.push({ from: cursor, to: rawDuration, factor: 1 });
  return { pieces, kept };
}

export function clipFilter({ pieces, mode, assName, outSeconds }) {
  const graph = [];
  if (pieces.length === 1) graph.push(`[0:v]fps=${FPS}[v0]`);
  else {
    graph.push(`[0:v]split=${pieces.length}${pieces.map((_, i) => `[a${i}]`).join("")}`);
    pieces.forEach((p, i) =>
      graph.push(
        `[a${i}]trim=start=${p.from.toFixed(3)}:end=${p.to.toFixed(3)},setpts=(PTS-STARTPTS)/${p.factor}[p${i}]`,
      ),
    );
    graph.push(
      `${pieces.map((_, i) => `[p${i}]`).join("")}concat=n=${pieces.length}:v=1:a=0,fps=${FPS}[v0]`,
    );
  }
  let last = "v0";
  if (mode === "phone") {
    const ph = LAYOUT.phone.phone;
    graph.push(`[v0]scale=${ph.w}:${ph.h}:flags=lanczos[ph]`);
    graph.push(`color=c=${LAYOUT.phone.canvas}:s=1440x900:r=${FPS}[bg]`);
    graph.push(`[bg][ph]overlay=${ph.x}:${ph.y}:shortest=1,format=yuv420p[v1]`);
    last = "v1";
  }
  graph.push(`[${last}]ass=${assName}[v2]`);
  graph.push(
    `[v2]fade=t=in:st=0:d=${DIP_SECONDS}:color=white,fade=t=out:st=${(outSeconds - DIP_SECONDS).toFixed(3)}:d=${DIP_SECONDS}:color=white,format=yuv420p,setsar=1[out]`,
  );
  return graph.join(";");
}

async function renderClip(meta, measure, finalDir) {
  const src = join(CLIPS, `${meta.name}.mp4`);
  const { pieces, kept } = speedPieces(meta.lapses ?? [], meta.seconds);
  const f = timeMapper(kept);
  const outSeconds = f(meta.seconds);
  const { ass, scheduled, warnings } = await buildAss({
    mode: meta.mode,
    labels: meta.labels.map((l) => ({ ...l, t: f(l.t) })),
    roles: meta.roles.map((r) => ({ ...r, t: f(r.t) })),
    cards: (meta.cards ?? []).map((c) => ({ from: f(c.from), to: f(c.to) })),
    duration: outSeconds,
    measure,
  });
  const assName = `${meta.name}.ass`;
  writeFileSync(join(finalDir, assName), ass);
  const out = join(finalDir, `${meta.name}.mp4`);
  run(
    [
      "-i",
      src,
      "-filter_complex",
      clipFilter({ pieces, mode: meta.mode, assName, outSeconds }),
      "-map",
      "[out]",
      ...ENCODE(20),
      out,
    ],
    finalDir,
  );
  return { out, seconds: durationOf(out), scheduled, warnings, sped: meta.seconds - outSeconds };
}

export async function assemble({ example = false, only = null, strict = false } = {}) {
  const all = readClipMetas().filter((m) => Boolean(m.example) === example);
  const notes = [];
  const metas = [];
  for (const m of all) {
    if (only && !only.has(m.id)) continue;
    if (m.failed) {
      notes.push(`${m.id} left out: its recording failed (record it again)`);
      continue;
    }
    if (!existsSync(join(CLIPS, `${m.name}.mp4`))) continue;
    metas.push(m);
  }
  if (!metas.length)
    throw new Error(`no scene clips found in ${CLIPS}${example ? " (example)" : ""}`);
  if (!example) {
    for (const id of EXPECTED_IDS)
      if (!metas.some((m) => m.id === id) && (!only || only.has(id))) notes.push(`${id} missing`);
  }

  const finalDir = join(WORK, example ? "final-example" : "final");
  rmSync(finalDir, { recursive: true, force: true });
  mkdirSync(finalDir, { recursive: true });
  mkdirSync(OUT, { recursive: true });

  const browser = await launchBrowser();
  const measurer = await createMeasurer(browser);
  const rendered = new Map();
  for (const m of metas) {
    const r = await renderClip(m, measurer.measure, finalDir);
    rendered.set(m.id, r);
    for (const w of r.warnings) notes.push(`${m.id}: ${w}`);
    for (const w of m.warnings ?? []) notes.push(`${m.id}: ${w}`);
  }
  await measurer.close();

  const cards = join(WORK, "cards");
  const opening = join(cards, "opening.mp4");
  const closing = join(cards, "closing.mp4");
  await makeCardClip(browser, OPENING_CARD, opening, CARD_SECONDS.opening);
  await makeCardClip(browser, CLOSING_CARD, closing, CARD_SECONDS.closing);

  const sequence = [{ file: opening, title: "Opening", kind: "card" }];
  for (let i = 0; i < PARTS.length; i++) {
    const part = PARTS[i];
    const inPart = metas.filter((m) => partOfId(m.id).part.key === part.key);
    if (!inPart.length) continue;
    const roleFile = join(cards, `role-${part.key}.mp4`);
    await makeCardClip(
      browser,
      { kind: "role", step: i + 1, title: part.card.title, line: part.card.line },
      roleFile,
      CARD_SECONDS.role,
    );
    sequence.push({ file: roleFile, title: `${part.role}`, kind: "role" });
    for (const m of inPart)
      sequence.push({
        file: rendered.get(m.id).out,
        title: `${m.id} ${m.title}`,
        kind: "scene",
        id: m.id,
        part: part.key,
      });
  }
  sequence.push({ file: closing, title: "Closing", kind: "card" });
  await browser.close();

  let t = 0;
  const chapters = [];
  for (const p of sequence) {
    p.start = t;
    p.length = durationOf(p.file);
    t += p.length;
    chapters.push(`${mmss(p.start)}  ${p.title}`);
  }

  const list = join(finalDir, "concat.txt");
  writeFileSync(
    list,
    sequence.map((p) => `file '${p.file.replaceAll("\\", "/")}'`).join("\n") + "\n",
  );
  const ffmeta = join(finalDir, "chapters.ffmeta");
  writeFileSync(
    ffmeta,
    ";FFMETADATA1\ntitle=TrustLinkTN by roles\n" +
      sequence
        .map(
          (p) =>
            `[CHAPTER]\nTIMEBASE=1/1000\nSTART=${Math.round(p.start * 1000)}\nEND=${Math.round((p.start + p.length) * 1000)}\ntitle=${p.title}\n`,
        )
        .join(""),
  );
  const film = example ? join(OUT, "trustlinktn-roles-example.mp4") : FILM;
  run(
    [
      "-f",
      "concat",
      "-safe",
      "0",
      "-i",
      list,
      "-i",
      ffmeta,
      "-map",
      "0:v",
      "-map_metadata",
      "1",
      "-c",
      "copy",
      "-movflags",
      "+faststart",
      film,
    ],
    finalDir,
  );
  writeFileSync(
    join(OUT, example ? "chapters-example.txt" : "chapters.txt"),
    chapters.join("\n") + "\n",
  );

  const total = durationOf(film);
  console.log("\nScene           raw s  film s  target   delta  labels  sped-up s");
  for (const m of metas) {
    const r = rendered.get(m.id);
    const delta = m.target
      ? `${(((r.seconds - m.target) / m.target) * 100).toFixed(0).padStart(4)} %`
      : "   n/a";
    console.log(
      `${m.id.padEnd(4)} ${m.slug.slice(0, 11).padEnd(11)} ${m.seconds.toFixed(1).padStart(6)} ${r.seconds
        .toFixed(1)
        .padStart(
          7,
        )} ${String(m.target ?? "-").padStart(7)} ${delta} ${String(r.scheduled.length).padStart(6)} ${r.sped.toFixed(1).padStart(10)}`,
    );
  }
  console.log("\n" + chapters.join("\n"));
  console.log(`\n${film}: ${total.toFixed(1)} s (${mmss(total)}), target ${FILM_RANGE.target} s`);
  if (!example && (total < FILM_RANGE.min || total > FILM_RANGE.max))
    notes.push(`the film is ${mmss(total)}: the brief asks for 6 to 8 minutes`);
  const check = spawnSync(FFMPEG, ["-v", "error", "-i", film, "-f", "null", "-"], {
    encoding: "utf8",
  });
  console.log(check.stderr.trim() ? `decode errors:\n${check.stderr}` : "decode check: clean");
  if (notes.length) console.log("\nNotes:\n" + notes.map((n) => "  - " + n).join("\n"));
  if (strict && notes.length) process.exitCode = 1;
  return { film, total, notes };
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2);
  await assemble({
    example: args.includes("--example"),
    strict: args.includes("--strict"),
    only: args.includes("--only") ? new Set(args[args.indexOf("--only") + 1].split(",")) : null,
  });
}
