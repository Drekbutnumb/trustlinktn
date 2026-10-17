// Builds the film from the scene clips: opening card + NN-slug.mp4 (in order) + closing card, then chapters.txt
// (the start time of each scene in the film) and the same chapters inside the MP4.
// Usage: node assemble.mjs        (reads data/demo-video/NN-slug.mp4 and _work/meta/NN-slug.json)
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  OUT,
  WORK,
  FFMPEG,
  durationOf,
  ffmpeg,
  launchBrowser,
  makeCardClip,
  readJson,
  todayLabel,
} from "./lib.mjs";

const mmss = (sec) => {
  const t = Math.round(sec);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};

const metaDir = join(WORK, "meta");
const metas = readdirSync(metaDir)
  .filter((f) => /^\d\d-.*\.json$/.test(f))
  .map((f) => ({ ...readJson(join(metaDir, f)), name: f.replace(/\.json$/, "") }))
  .filter((m) => m.num < 90 && existsSync(join(OUT, `${m.name}.mp4`)))
  .sort((a, b) => a.num - b.num);
if (!metas.length) throw new Error("no scene clips found in " + OUT);

const browser = await launchBrowser();
const opening = join(WORK, "cards", "opening.mp4");
const closing = join(WORK, "cards", "closing.mp4");
await makeCardClip(
  browser,
  {
    kind: "open",
    title: "TrustLinkTN — evidence-backed trust for informal e-commerce in Tunisia",
    line: `Live demo recording · ${todayLabel()}`,
  },
  opening,
  4,
);
await makeCardClip(browser, { kind: "close", title: "Thank you" }, closing, 3.5);
await browser.close();

const parts = [{ file: opening, title: "Opening" }];
for (const m of metas)
  parts.push({ file: join(OUT, `${m.name}.mp4`), title: `${m.num}. ${m.title}` });
parts.push({ file: closing, title: "Thank you" });

let t = 0;
const chapters = [];
for (const p of parts) {
  p.start = t;
  p.length = durationOf(p.file);
  t += p.length;
  chapters.push(`${mmss(p.start)}  ${p.title}`);
}

const list = join(WORK, "concat.txt");
writeFileSync(list, parts.map((p) => `file '${p.file.replaceAll("\\", "/")}'`).join("\n") + "\n");
const meta = join(WORK, "chapters.ffmeta");
writeFileSync(
  meta,
  ";FFMETADATA1\ntitle=TrustLinkTN demo\n" +
    parts
      .map(
        (p) =>
          `[CHAPTER]\nTIMEBASE=1/1000\nSTART=${Math.round(p.start * 1000)}\nEND=${Math.round((p.start + p.length) * 1000)}\ntitle=${p.title}\n`,
      )
      .join(""),
);
const film = join(OUT, "trustlinktn-demo.mp4");
ffmpeg([
  "-f",
  "concat",
  "-safe",
  "0",
  "-i",
  list,
  "-i",
  meta,
  "-map",
  "0:v",
  "-map_metadata",
  "1",
  "-c",
  "copy",
  "-movflags",
  "+faststart",
  film,
]);
writeFileSync(join(OUT, "chapters.txt"), chapters.join("\n") + "\n");

const total = durationOf(film);
console.log(chapters.join("\n"));
console.log(
  `\n${film}: ${total.toFixed(1)} s (${mmss(total)}), sum of the parts ${t.toFixed(1)} s`,
);
// A decode pass over the whole file: any splice problem shows as an error here.
const check = spawnSync(FFMPEG, ["-v", "error", "-i", film, "-f", "null", "-"], {
  encoding: "utf8",
});
console.log(check.stderr.trim() ? `decode errors:\n${check.stderr}` : "decode check: clean");
