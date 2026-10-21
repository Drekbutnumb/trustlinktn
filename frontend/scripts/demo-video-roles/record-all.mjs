import { readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { assemble } from "./assemble.mjs";
import {
  HERE,
  STATE_FILE,
  launchBrowser,
  preflight,
  recordRoleScene,
  sceneRank,
} from "./roles-lib.mjs";

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const value = (name) => (flag(name) ? args[args.indexOf(name) + 1] : null);

const dir = join(HERE, "scenes");
const files = readdirSync(dir).filter((f) => /^[A-Z]\d+-.+\.mjs$/.test(f));
const scenes = [];
for (const file of files) scenes.push((await import(pathToFileURL(join(dir, file)).href)).scene);

const example = flag("--example");
const only = value("--only") ? new Set(value("--only").split(",")) : null;
const pool = scenes
  .filter((s) => s.example === example)
  .filter((s) => !only || only.has(s.id))
  .sort((a, b) => sceneRank(a.id) - sceneRank(b.id));

function recordingOrder(list) {
  const readOnly = list.filter((s) => !s.changesData && !s.after.length);
  const writers = list.filter((s) => s.changesData || s.after.length);
  const ordered = [...readOnly];
  const pending = [...writers];
  while (pending.length) {
    const next = pending.findIndex((s) => s.after.every((id) => !pending.some((p) => p.id === id)));
    ordered.push(...pending.splice(next === -1 ? 0 : next, 1));
  }
  return ordered;
}

const order = recordingOrder(pool);
if (flag("--list")) {
  for (const s of order)
    console.log(
      `${s.id.padEnd(3)} ${s.part.padEnd(9)} ${s.mode.padEnd(5)} ${(s.persona ?? s.account ?? "guest").padEnd(14)} ${
        s.changesData ? "changes data" : "read only   "
      } ${s.after.length ? "after " + s.after.join(",") : ""} ${s.title}`,
    );
  process.exit(0);
}
if (!order.length)
  throw new Error("no scene matches (scene files live in scenes/, named B1-slug.mjs)");
await preflight({ phone: order.some((s) => s.mode === "phone") });
if (!only && !example) rmSync(STATE_FILE, { force: true });

const browser = await launchBrowser();
const results = [];
for (const scene of order) {
  try {
    const r = await recordRoleScene(scene, { browser });
    results.push({
      id: scene.id,
      ok: !r.failed,
      seconds: r.seconds,
      target: scene.target,
      errors: r.errors,
    });
  } catch (error) {
    console.error(error);
    results.push({
      id: scene.id,
      ok: false,
      seconds: 0,
      target: scene.target,
      errors: [String(error)],
    });
  }
}
await browser.close();

console.log("\nScene summary:");
for (const r of results.sort((a, b) => sceneRank(a.id) - sceneRank(b.id)))
  console.log(
    `  ${r.id.padEnd(3)} ${r.ok ? "ok    " : "FAILED"}  ${r.seconds.toFixed(1).padStart(5)} s raw  (target ${r.target ?? "-"} s)  ${r.errors.length} page error(s)`,
  );
const failed = results.filter((r) => !r.ok);
if (!flag("--no-assemble")) await assemble({ example, only });
if (failed.length) process.exitCode = 1;
