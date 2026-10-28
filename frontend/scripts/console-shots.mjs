import { chromium } from "@playwright/test";

const out = process.argv[2];
const base = "http://127.0.0.1:3000";
const browser = await chromium.launch();

async function shoot(email, pages, scheme) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, colorScheme: scheme });
  const page = await ctx.newPage();
  await page.goto(`${base}/moderation/sign-in`);
  await page.fill("input[type=email]", email);
  await page.fill("input[type=password]", "TrustDemo#2026");
  await page.click("button[type=submit]");
  await page.waitForURL(/\/moderation(\?|$)/, { timeout: 30000 });
  for (const [name, path] of pages) {
    await page.goto(base + path);
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/${name}.png` });
  }
  await ctx.close();
}

const empty = await browser.newPage({ viewport: { width: 1440, height: 900 } });
await empty.goto(`${base}/moderation/sign-in`);
await empty.waitForTimeout(2000);
await empty.screenshot({ path: `${out}/signin.png` });
await shoot("nour.team@demo.trustlink.test", [["admin-home", "/moderation"], ["admin-staff", "/moderation/staff"], ["admin-access", "/moderation/access"], ["admin-claims-light", "/moderation/claims"]], "light");
await shoot("sana.team@demo.trustlink.test", [["mod-home", "/moderation"], ["mod-staff", "/moderation/staff"], ["mod-userapp", "/home"]], "dark");
await browser.close();
