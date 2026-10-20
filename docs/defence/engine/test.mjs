import { createRequire } from "node:module";
import { existsSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const require = createRequire(join(here, "../../../frontend/package.json"));
const { chromium } = require("@playwright/test");

const target = process.argv[2] || join(here, "../versions/_starter");
let file = resolve(target);
if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
if (!existsSync(file)) { console.error(`not found: ${file}`); process.exit(2); }
const base = pathToFileURL(file).href;

let failures = 0;
const ok = (cond, label, extra) => {
  console.log(`${cond ? "ok  " : "FAIL"} ${label}${!cond && extra !== undefined ? ` — got ${JSON.stringify(extra)}` : ""}`);
  if (!cond) failures += 1;
};
const idx = (p) => p.evaluate(() => window.Deck.index);
const settle = (p) => p.evaluate(() => window.DeckProbe.settled());
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1366, height: 768 }, hasTouch: true });
const errors = [];
context.on("page", (p) => {
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
});
const page = await context.newPage();
try {
  await page.goto(base);
  await page.waitForFunction(() => window.DeckProbe && document.documentElement.classList.contains("ready"));
  await settle(page);
  const total = await page.evaluate(() => window.DeckProbe.count());
  ok(total >= 2, `deck has ${total} slides`);
  ok((await idx(page)) === 0 && (await page.evaluate(() => location.hash)) === "#1", "starts on slide 1 with #1");
  ok(await page.evaluate(() => document.querySelectorAll('section[aria-roledescription="slide"][aria-label]').length === window.DeckProbe.count()), "every slide is a labelled section");
  const fit = await page.evaluate(() => { const r = document.querySelector(".deck-stage").getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.left), y: Math.round(r.top) }; });
  ok(Math.abs(fit.w - 1365.3) <= 1 && Math.abs(fit.h - 768) <= 1 && fit.x === 0 && fit.y === 0, "stage fits a 1366x768 window (height-bound, centred)", fit);
  await page.setViewportSize({ width: 1000, height: 900 });
  await wait(150);
  const fit2 = await page.evaluate(() => { const r = document.querySelector(".deck-stage").getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), y: Math.round(r.top) }; });
  ok(fit2.w === 1000 && Math.abs(fit2.h - 562.5) <= 1 && Math.abs(fit2.y - 168.75) <= 1, "stage re-fits and letterboxes on resize", fit2);
  await page.setViewportSize({ width: 1366, height: 768 });

  await page.keyboard.press("Space");
  ok((await idx(page)) === 1, "Space goes to the next slide");
  await settle(page);
  ok(await page.evaluate(() => [...document.querySelectorAll(".slide.is-current [data-build]")].every((b) => b.classList.contains("on"))), "builds reveal by themselves after the slide opens");
  const builds = await page.evaluate(() => [...document.querySelectorAll(".slide.is-current [data-build]")].map((b) => b.style.transitionDelay));
  ok(builds.length > 1 && new Set(builds).size > 1, "builds are staggered", builds);
  await page.keyboard.press("PageDown");
  ok((await idx(page)) === 2, "PageDown goes to the next slide");
  await page.mouse.click(683, 384);
  ok((await idx(page)) === 3, "a click on the slide goes to the next slide");
  await page.keyboard.press("ArrowLeft");
  ok((await idx(page)) === 2, "ArrowLeft goes back");
  await page.keyboard.press("Backspace");
  ok((await idx(page)) === 1, "Backspace goes back");
  await page.keyboard.press("End");
  ok((await idx(page)) === total - 1, "End goes to the last slide");
  await page.keyboard.press("Home");
  ok((await idx(page)) === 0, "Home goes to the first slide");
  await page.keyboard.press("3");
  await page.keyboard.press("Enter");
  ok((await idx(page)) === 2 && (await page.evaluate(() => location.hash)) === "#3", "digits then Enter go to that slide and set the hash");
  ok(await page.evaluate(() => document.querySelector(".deck-live").textContent.startsWith("Slide 3 of")), "the live region announces the slide");

  await page.evaluate(() => { location.hash = "#2"; });
  await wait(100);
  ok((await idx(page)) === 1, "changing the hash moves the deck");
  await page.goto(`${base}#4`);
  await page.waitForFunction(() => window.DeckProbe && document.documentElement.classList.contains("ready"));
  ok((await idx(page)) === 3, "reload with #4 opens slide 4");

  await page.mouse.move(600, 400);
  await page.mouse.move(640, 420);
  ok((await page.evaluate(() => document.querySelector(".deck-bar").dataset.hidden)) === "0", "the control bar shows on mouse move");
  await wait(3000);
  ok((await page.evaluate(() => document.querySelector(".deck-bar").dataset.hidden)) === "1", "the control bar hides 2.5 s after the mouse stops");
  const barBox = await page.evaluate(() => { const r = document.querySelector(".deck-bar").getBoundingClientRect(); return r.top >= innerHeight; });
  ok(barBox, "the hidden bar sits below the window");
  await page.mouse.move(650, 430);
  await page.evaluate(() => document.querySelector('.deck-bar [data-act="next"]').click());
  ok((await idx(page)) === 4, "the next button works");
  ok(await page.evaluate(() => document.activeElement !== document.querySelector('.deck-bar [data-act="next"]')), "a clicked control button gives up focus");
  await page.keyboard.press("ArrowLeft");
  await page.evaluate(() => document.querySelector('.deck-bar [data-act="prev"]').focus());
  await page.keyboard.press("Space");
  await wait(80);
  ok((await idx(page)) === 2, "Space on a focused bar button still changes the slide (native click)");
  await page.evaluate(() => document.querySelector(".deck-viewport").focus());

  const fsLabelBefore = await page.evaluate(() => document.querySelector('.deck-bar [data-act="fullscreen"]').getAttribute("aria-label"));
  await page.evaluate(() => document.querySelector('.deck-bar [data-act="fullscreen"]').click());
  await wait(400);
  const fsState = await page.evaluate(() => ({ el: !!document.fullscreenElement, label: document.querySelector('.deck-bar [data-act="fullscreen"]').getAttribute("aria-label"), pressed: document.querySelector('.deck-bar [data-act="fullscreen"]').getAttribute("aria-pressed") }));
  ok(fsState.el && fsState.label !== fsLabelBefore && fsState.pressed === "true", "the fullscreen button enters full screen and changes its label", fsState);
  await page.keyboard.press("Escape");
  await wait(400);
  ok(!(await page.evaluate(() => !!document.fullscreenElement)) && (await page.evaluate(() => document.querySelector(".deck-overview").hidden)), "Escape leaves full screen first and does not open the overview");
  await page.keyboard.press("Escape");
  ok(!(await page.evaluate(() => document.querySelector(".deck-overview").hidden)), "a second Escape opens the overview");
  ok((await page.evaluate(() => document.querySelectorAll(".deck-overview .ov-item").length)) === total, "the overview shows every slide");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  ok((await page.evaluate(() => document.querySelector(".deck-overview").hidden)) && (await idx(page)) === 3, "arrow + Enter in the overview jumps to that slide");
  await page.keyboard.press("g");
  await page.click(".deck-overview .ov-item[data-i='1']");
  ok((await idx(page)) === 1, "clicking a thumbnail jumps to that slide");

  await page.keyboard.press("b");
  ok(await page.evaluate(() => document.querySelector(".deck-black").classList.contains("on")), "B shows the black screen");
  await page.keyboard.press("Space");
  ok(!(await page.evaluate(() => document.querySelector(".deck-black").classList.contains("on"))) && (await idx(page)) === 1, "a key leaves the black screen without changing the slide");
  await page.keyboard.press("h");
  ok(!(await page.evaluate(() => document.querySelector(".deck-help").hidden)), "H opens the help");
  await page.keyboard.press("Escape");
  ok(await page.evaluate(() => document.querySelector(".deck-help").hidden), "Escape closes the help");
  await page.keyboard.press("n");
  ok(!(await page.evaluate(() => document.querySelector(".deck-notes").hidden)) && (await page.evaluate(() => document.querySelector(".deck-notes").textContent.length > 20)), "N opens the notes drawer with the notes");
  await page.keyboard.press("n");

  const themes = await page.evaluate(() => window.Deck.themes);
  if (themes.length > 1) {
    const t0 = await page.evaluate(() => window.Deck.theme);
    await page.keyboard.press("t");
    const t1 = await page.evaluate(() => window.Deck.theme);
    ok(t1 !== t0 && themes.includes(t1), "T cycles the theme");
    await page.reload();
    await page.waitForFunction(() => window.DeckProbe && document.documentElement.classList.contains("ready"));
    ok((await page.evaluate(() => window.Deck.theme)) === t1, "the theme is remembered after a reload");
    await page.keyboard.press("t");
  }

  await page.keyboard.press("Home");
  await page.keyboard.press("s");
  ok(await page.evaluate(() => window.Deck.stepMode && document.querySelector('.deck-bar [data-act="steps"]').getAttribute("aria-pressed") === "true"), "S turns on step mode and the bar shows it");
  await page.keyboard.press("Space");
  await settle(page);
  const stepState = await page.evaluate(() => ({ index: window.Deck.index, step: window.Deck.step, on: document.querySelectorAll(".slide.is-current [data-build].on").length, all: document.querySelectorAll(".slide.is-current [data-build]").length }));
  ok(stepState.index === 1 && stepState.step === 0 && stepState.on === 0, "in step mode a new slide opens with its builds hidden", stepState);
  await page.keyboard.press("Space");
  await settle(page);
  const step1 = await page.evaluate(() => ({ index: window.Deck.index, step: window.Deck.step, on: document.querySelectorAll(".slide.is-current [data-build].on").length }));
  ok(step1.index === 1 && step1.step === 1 && step1.on > 0, "in step mode Space reveals the next build", step1);
  await page.keyboard.press("s");
  ok(!(await page.evaluate(() => window.Deck.stepMode)), "S turns step mode off again");

  await page.evaluate(() => {
    const v = document.querySelector(".deck-viewport");
    const mk = (type, x) => new TouchEvent(type, { bubbles: true, changedTouches: [new Touch({ identifier: 1, target: v, clientX: x, clientY: 300 })] });
    v.dispatchEvent(mk("touchstart", 900));
    v.dispatchEvent(mk("touchend", 500));
  });
  ok((await idx(page)) === 2, "a left swipe goes to the next slide");
  await page.evaluate(() => {
    const v = document.querySelector(".deck-viewport");
    const mk = (type, x) => new TouchEvent(type, { bubbles: true, changedTouches: [new Touch({ identifier: 1, target: v, clientX: x, clientY: 300 })] });
    v.dispatchEvent(mk("touchstart", 300));
    v.dispatchEvent(mk("touchend", 800));
  });
  ok((await idx(page)) === 1, "a right swipe goes back");

  const [popup] = await Promise.all([context.waitForEvent("page"), page.keyboard.press("p")]);
  await popup.waitForFunction(() => window.DeckProbe && document.documentElement.classList.contains("ready"));
  await wait(400);
  ok((await popup.evaluate(() => window.Deck.mode)) === "presenter", "P opens the presenter window");
  ok((await popup.evaluate(() => window.Deck.index)) === 1, "the presenter opens on the current slide");
  ok(await popup.evaluate(() => document.querySelector(".pv-notes").textContent.length > 20 && document.querySelector('[data-pv="next"] .slide') !== null && /\d\d:\d\d/.test(document.querySelector('[data-pv="clock"]').textContent)), "the presenter shows notes, the next slide and the clock");
  await popup.keyboard.press("ArrowRight");
  await wait(300);
  ok((await idx(page)) === 2 && (await popup.evaluate(() => window.Deck.index)) === 2, "a key in the presenter moves the main window");
  await page.keyboard.press("ArrowRight");
  await wait(300);
  ok((await popup.evaluate(() => window.Deck.index)) === 3, "a key in the main window moves the presenter");
  ok(await popup.evaluate(() => document.querySelector('[data-pv="link"]').classList.contains("ok")), "the presenter reports the link");
  const budget = await popup.evaluate(() => document.querySelector('[data-pv="budget"]').textContent);
  ok(/\d\d:\d\d \/ \d\d:\d\d/.test(budget) || /\d\d:\d\d/.test(budget), "the presenter shows the time spent on the slide against its budget", budget);
  await popup.close();

  const exp = await context.newPage();
  await exp.goto(`${base}?export`);
  await exp.waitForFunction(() => window.DeckProbe);
  await settle(exp);
  const expState = await exp.evaluate(() => ({ mode: document.documentElement.dataset.mode, visible: [...document.querySelectorAll(".slide")].every((s) => getComputedStyle(s).visibility === "visible" && s.getBoundingClientRect().height === 1080), builds: [...document.querySelectorAll("[data-build]")].every((b) => b.classList.contains("on")), chrome: !document.querySelector(".deck-bar") }));
  ok(expState.mode === "export" && expState.visible && expState.builds && expState.chrome, "?export renders every slide in order with builds visible and no chrome", expState);
  await exp.close();

  const chk = await context.newPage();
  await chk.goto(`${base}?check#2`);
  await chk.waitForFunction(() => window.DeckProbe && document.documentElement.classList.contains("ready"));
  await settle(chk);
  await wait(300);
  ok(await chk.evaluate(() => typeof window.DeckAudit === "function"), "?check loads the audit");
  ok((await chk.evaluate(() => document.querySelectorAll("[data-check-flag]").length)) === 0, "?check finds nothing to flag in the starter");
  await chk.close();
} finally {
  await browser.close();
}
ok(errors.length === 0, "no page or console errors", errors);
console.log(failures ? `\n${failures} check(s) failed.` : "\nAll engine checks passed.");
process.exit(failures ? 1 : 0);
