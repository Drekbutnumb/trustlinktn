import { launchBrowser, recordScene } from "./lib.mjs";

const scenes = [];
for (const file of [
  "01-store-check",
  "02-public-dispute",
  "03-home-and-guide",
  "04-phone-and-buyer-check",
  "05-file-claim",
  "06-moderation",
  "07-store-answers-appeal",
  "08-stolen-photos-facts",
  "09-delivery",
  "10-communities",
  "11-market-order",
  "12-messages",
  "13-ma-boutique",
  "14-ai-staff",
  "15-phone-app",
  "16-arabic",
]) {
  scenes.push((await import(`./${file}.mjs`)).scene);
}

const args = process.argv.slice(2);
const only = args.includes("--only")
  ? new Set(args[args.indexOf("--only") + 1].split(",").map(Number))
  : null;
const CHANGES_DATA = new Set([5, 6, 7, 11, 12, 13]);
const order = [
  ...scenes.filter((s) => !CHANGES_DATA.has(s.num)),
  ...scenes.filter((s) => CHANGES_DATA.has(s.num)),
];

const browser = await launchBrowser();
const results = [];
for (const scene of order) {
  if (only && !only.has(scene.num)) continue;
  try {
    const r = await recordScene(scene, { browser });
    results.push({
      num: scene.num,
      ok: !r.errors.some((e) => e.startsWith("SCENE FAILED")),
      seconds: r.seconds,
      errors: r.errors,
    });
  } catch (error) {
    console.error(error);
    results.push({ num: scene.num, ok: false, seconds: 0, errors: [String(error)] });
  }
}
await browser.close();
console.log("\nScene summary:");
for (const r of results.sort((a, b) => a.num - b.num)) {
  console.log(
    `  ${String(r.num).padStart(2, "0")}  ${r.ok ? "ok    " : "FAILED"}  ${r.seconds.toFixed(1)} s  ${r.errors.length} page error(s)`,
  );
}
if (!args.includes("--no-assemble")) await import("./assemble.mjs");
