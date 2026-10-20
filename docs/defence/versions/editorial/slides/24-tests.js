(() => {
  const F = window.Fig;
  const rows = [
    ["Backend · pytest", 3678, "784 unit + 2,894 integration", [784, 2894]],
    ["Website · Vitest", 2703, "unit", [2703]],
    ["Website · Playwright", 448, "end to end, real backend, demo seed", [448]],
    ["Phone app · Jest", 961, "unit, 78 suites", [961]],
    ["Phone app · Playwright", 32, "flows on the web build", [32]],
  ];
  const x0 = 440;
  const px = F.scale(0, 4000, x0, 900);
  const y0 = 84;
  const rh = 76;
  const ticks = [0, 1000, 2000, 3000, 4000].map((v) => `${F.line(px(v), 44, px(v), y0 + rows.length * rh - 26, "grid")}${F.text(px(v), y0 + rows.length * rh, F.fmt(v), "tick", { "text-anchor": "middle" })}`).join("");
  const body = rows.map((r, i) => {
    const y = y0 + i * rh;
    let x = x0;
    const segs = r[3].map((s, k) => {
      const w = px(s) - x0;
      const out = `<rect class="${r[3].length > 1 && k === 0 ? "s3" : "s1"} gx" data-build="${i + 1}" data-build-delay="${300 + k * 350}" x="${F.r(x)}" y="${y - 16}" width="${F.r(Math.max(w - 2, 2))}" height="30" rx="3"/>`;
      x += w;
      return out;
    }).join("");
    return `
      ${F.text(0, y + 2, r[0], "lab b")}
      ${F.text(0, y + 30, r[2], "tick")}
      ${segs}
      ${F.text(x + 14, y + 6, F.fmt(r[1]), "val", { "data-build": i + 1 })}`;
  }).join("");

  Deck.slide({
    id: "tests",
    class: "s-tests",
    title: "Quality",
    part: "How it was built",
    time: 50,
    notes: `Every part is covered by automated tests, all passing on the merged code of the twentieth of October. Three thousand six hundred seventy-eight backend tests: seven hundred eighty-four unit tests and two thousand eight hundred ninety-four integration tests on a real database. Two thousand seven hundred and three unit tests for the website, and four hundred forty-eight end-to-end tests in a real browser, on the real backend with the demo data. For the phone app, nine hundred sixty-one unit tests in seventy-eight suites, and thirty-two flows on its web build.

Seven thousand eight hundred twenty-two in all. Each hard rule has its own guarantee test that runs across the whole API: no public answer carries a full phone number, no route lists reported people, no AI code sets an outcome.`,
    html: String.raw`
      <header class="mast"><span><b class="n">24</b>Quality</span><span class="brand">TrustLink<b>TN</b></span></header>
      <h2 class="head">Every rule is <em>guarded by a test</em>.</h2>
      <div class="g fill">
        <div class="c5 hero">
          <span class="v md" data-count="7822">7,822</span>
          <span class="l">automated tests, all passing on 20 October 2026</span>
          <span class="s" data-build="5">One guarantee test per hard rule, across the whole API: no public answer carries a full phone number, no route lists reported people, no AI code sets an outcome or a sanction.</span>
        </div>
        <div class="fig c7">
          <svg viewBox="0 0 974 470" role="img" aria-label="Tests by suite: backend pytest 3,678 (784 unit and 2,894 integration), website Vitest 2,703, website Playwright 448, phone app Jest 961, phone app Playwright flows 32.">
            ${F.text(x0, 30, "Tests by suite", "k")}
            ${ticks}
            ${body}
          </svg>
        </div>
      </div>
      <p class="src"><span>Source: report, Table 2.1 · Maintainability and evolvability; Conclusion</span><span>Backend, website and phone app · exit code 0</span></p>
    `,
  });
})();
