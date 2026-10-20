import { chromium, outFile, settle, webPage } from "./lib.mjs";

async function box(locator) {
  const b = await locator.first().boundingBox();
  if (!b) throw new Error("element has no box");
  return b;
}

async function clipShot(page, file, rect) {
  const vp = page.viewportSize();
  const x = Math.max(0, Math.round(rect.x));
  const y = Math.max(0, Math.round(rect.y));
  const width = Math.min(Math.round(rect.width), vp.width - x);
  const height = Math.min(Math.round(rect.height), vp.height - y);
  await page.screenshot({ path: file, clip: { x, y, width, height }, animations: "disabled" });
  console.log(`  ${file.split(/[\\/]/).pop()}  ${width} x ${height} css px`);
  return file;
}

async function warmTraffic(context) {
  const paths = ["/fr", "/fr/market", "/fr/check", "/fr/disputes", "/fr/transparency"];
  for (let round = 0; round < 2; round += 1) {
    for (const path of paths) {
      const page = await context.newPage();
      await page.goto(path);
      await settle(page, 300);
      await page.close();
    }
  }
}

export async function c2Health(browser, theme) {
  const { context, page } = await webPage(browser, { theme, persona: "admin", width: 1440, height: 1300 });
  if (theme === "light") await warmTraffic(context);
  await page.goto("/moderation/system?part=health");
  await settle(page, 1200);
  const panel = page.getByTestId("system-health");
  await panel.waitFor();
  await page.getByTestId("health-tiles").waitFor();
  await page.getByTestId("health-chart").waitFor();
  await page.waitForTimeout(800);
  const whole = await box(panel);
  const tiles = await box(page.getByTestId("health-tiles"));
  const top = Math.max(0, whole.y - 12);
  const bottom = tiles.y + tiles.height + 22;
  await clipShot(page, outFile("c2-health", { theme }), {
    x: whole.x - 12,
    y: top,
    width: whole.width + 24,
    height: bottom - top,
  });
  await context.close();
}

const browser = await chromium.launch();
try {
  for (const theme of ["light", "dark"]) await c2Health(browser, theme);
} finally {
  await browser.close();
}
