import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = new URL("..", import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1");
const budget = JSON.parse(readFileSync(join(root, "bundle-budget.json"), "utf8"));
const statsPath = join(root, ".next", "diagnostics", "route-bundle-stats.json");
const json = process.argv.includes("--json");

if (!existsSync(statsPath)) {
  console.error(`no ${statsPath}: run \`pnpm build\` first`);
  process.exit(2);
}

const stats = JSON.parse(readFileSync(statsPath, "utf8"));
const kb = (n) => `${(n / 1024).toFixed(0)} KB`;

function pageHtml(dir, acc = []) {
  if (!existsSync(dir)) return acc;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) pageHtml(full, acc);
    else if (entry.name.endsWith(".html")) acc.push({ path: full, bytes: statSync(full).size });
  }
  return acc;
}

const routes = stats
  .map((r) => ({ route: r.route, bytes: r.firstLoadUncompressedJsBytes }))
  .sort((a, b) => b.bytes - a.bytes);
const over = routes.filter((r) => r.bytes > budget.maxFirstLoadJsBytes);
const html = pageHtml(join(root, ".next", "server", "app")).filter((h) =>
  budget.htmlPages.some((p) => h.path.replaceAll("\\", "/").endsWith(p)),
);
const htmlOver = html.filter((h) => h.bytes > budget.maxPageHtmlBytes);

const summary = {
  routes: routes.length,
  largestFirstLoadJs: routes[0]?.bytes ?? 0,
  smallestFirstLoadJs: routes.at(-1)?.bytes ?? 0,
  html: Object.fromEntries(
    html.map((h) => [h.path.replaceAll("\\", "/").split("/server/app/")[1], h.bytes]),
  ),
};

if (json) {
  console.log(JSON.stringify(summary, null, 2));
} else {
  console.log(
    `${routes.length} routes, first-load JS ${kb(summary.smallestFirstLoadJs)} to ` +
      `${kb(summary.largestFirstLoadJs)} (ceiling ${kb(budget.maxFirstLoadJsBytes)})`,
  );
  for (const [path, bytes] of Object.entries(summary.html))
    console.log(`  ${path}: ${kb(bytes)} (ceiling ${kb(budget.maxPageHtmlBytes)})`);
}

for (const r of over) console.error(`over the budget: ${r.route} loads ${kb(r.bytes)} of JS first`);
for (const h of htmlOver) console.error(`over the budget: ${h.path} is ${kb(h.bytes)}`);
process.exit(over.length || htmlOver.length ? 1 : 0);
