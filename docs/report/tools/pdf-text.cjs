const fs = require("fs");
const { chromium } = require(require("path").join(__dirname, "../../../frontend/node_modules/@playwright/test"));

const [pdfPath, outFile] = process.argv.slice(2);

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent(`<html><body>
    <script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>
  </body></html>`);
  await page.waitForFunction(() => window.pdfjsLib !== undefined, null, { timeout: 60000 });
  const b64 = fs.readFileSync(pdfPath).toString("base64");
  const texts = await page.evaluate(async (data) => {
    const lib = window.pdfjsLib;
    lib.GlobalWorkerOptions.workerSrc =
      "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
    const doc = await lib.getDocument({ data: bytes }).promise;
    const out = [];
    for (let n = 1; n <= doc.numPages; n += 1) {
      const p = await doc.getPage(n);
      const tc = await p.getTextContent();
      const lines = [];
      let last = null;
      for (const it of tc.items) {
        const y = Math.round(it.transform[5]);
        const size = Math.round(Math.hypot(it.transform[0], it.transform[1]) * 10) / 10;
        if (last && Math.abs(last.y - y) < 2) last.text += it.str;
        else {
          last = { y, size, font: it.fontName, text: it.str };
          lines.push(last);
        }
      }
      out.push({ n, lines: lines.filter((l) => l.text.trim()) });
    }
    return out;
  }, b64);
  fs.writeFileSync(outFile, JSON.stringify(texts, null, 1));
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
