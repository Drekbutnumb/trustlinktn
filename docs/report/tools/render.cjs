// Renders every page of a PDF to PNG with pdf.js inside headless Chromium (Playwright).
// Usage: node render.cjs <pdf> <outdir> [scale]
const fs = require("fs");
const path = require("path");
const { chromium } = require("D:/trustlinktn/frontend/node_modules/@playwright/test");

const [pdfPath, outDir, scaleArg] = process.argv.slice(2);
const scale = Number(scaleArg || 1.6);
fs.mkdirSync(outDir, { recursive: true });

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent(`<html><body>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
  </body></html>`);
  await page.waitForFunction(() => window.pdfjsLib !== undefined, null, { timeout: 60000 });
  const b64 = fs.readFileSync(pdfPath).toString("base64");
  const count = await page.evaluate(async (data) => {
    const lib = window.pdfjsLib;
    lib.GlobalWorkerOptions.workerSrc =
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    window.__doc = await lib.getDocument({ data: bytes }).promise;
    return window.__doc.numPages;
  }, b64);
  console.log("pages", count);
  for (let n = 1; n <= count; n += 1) {
    const url = await page.evaluate(
      async ([n, scale]) => {
        const p = await window.__doc.getPage(n);
        const vp = p.getViewport({ scale });
        const c = document.createElement("canvas");
        c.width = vp.width;
        c.height = vp.height;
        await p.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
        return c.toDataURL("image/png");
      },
      [n, scale],
    );
    fs.writeFileSync(
      path.join(outDir, `p${String(n).padStart(3, "0")}.png`),
      Buffer.from(url.split(",")[1], "base64"),
    );
  }
  // the text of every page too (structure, headings, captions)
  const texts = await page.evaluate(async () => {
    const out = [];
    for (let n = 1; n <= window.__doc.numPages; n += 1) {
      const p = await window.__doc.getPage(n);
      const tc = await p.getTextContent();
      const lines = [];
      let last = null;
      for (const it of tc.items) {
        const y = Math.round(it.transform[5]);
        const size = Math.round(Math.hypot(it.transform[0], it.transform[1]) * 10) / 10;
        const font = it.fontName;
        if (last && Math.abs(last.y - y) < 2) last.text += it.str;
        else {
          last = { y, size, font, text: it.str };
          lines.push(last);
        }
      }
      out.push({ n, lines: lines.filter((l) => l.text.trim()) });
    }
    return out;
  });
  fs.writeFileSync(path.join(outDir, "text.json"), JSON.stringify(texts, null, 1));
  await browser.close();
  console.log("done");
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
