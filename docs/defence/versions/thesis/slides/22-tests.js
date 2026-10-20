(() => {
  const rows = [
    ["Backend · pytest", 3678, "784 unit + 2,894 integration"],
    ["Website · Vitest", 2703, "unit tests"],
    ["Website · Playwright", 448, "end-to-end, real backend, demo seed"],
    ["Phone app · Jest", 961, "unit tests, 78 suites"],
    ["Phone app · Playwright", 32, "flows on the web build"],
  ];
  const max = 3678;
  const left = 300;
  const width = 500;
  const bars = rows.map(([label, n, what], i) => {
    const y = 26 + i * 76;
    const w = Math.max(5, (n / max) * width);
    return String.raw`
      <g data-build="${i + 1}">
        <text class="t" x="0" y="${y + 24}">${label}</text>
        <text class="s" x="0" y="${y + 52}">${what}</text>
        <rect class="${i === 0 ? "cap" : ""}" x="${left}" y="${y + 6}" width="${w.toFixed(1)}" height="40" rx="4" fill="${i === 0 ? "var(--red)" : "var(--chart-2)"}"/>
        <text class="m" x="${(left + w + 14).toFixed(1)}" y="${y + 34}">${n.toLocaleString("en-US")}</text>
      </g>`;
  }).join("");

  Deck.slide({
    id: "tests",
    title: "Evaluation: 7,822 automated tests",
    part: "7 · Evaluation",
    time: 40,
    notes: `Section seven, the evaluation, in three parts: the tests, the evidence benchmark and the scale test. Every part is covered by automated tests, all passing on the merged code of the twentieth of October 2026: three thousand six hundred seventy-eight backend tests, seven hundred eighty-four unit and two thousand eight hundred ninety-four integration tests on a real database; two thousand seven hundred three unit tests for the website and four hundred forty-eight end-to-end tests in a real browser on the real backend with the demo seed; nine hundred sixty-one unit tests and thirty-two flows for the phone application. Seven thousand eight hundred twenty-two in all.

Each hard rule has a guarantee test that runs across the whole API: no public answer carries a full phone number, no route lists reported people, no AI code sets an outcome. A failure crawl opens the one hundred eleven pages of the website while the API answers 503, the network fails, answers take four seconds, or the API answers 429: four hundred forty-four checks, and each page must show the cause and a retry button. A continuous integration workflow is set up for every push; on the twentieth of October it had not yet run on GitHub, so the same checks were run on the development machine.`,
    html: String.raw`
      <header class="head"><span class="sec"><b>§ 7</b>Evaluation · Tests</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
      <h2>7,822 automated tests, all passing on 20 October 2026, with one guarantee test per hard rule.</h2>
      <div class="cols-3-2 fill">
        <figure class="fig">
          <div class="img" style="border:0;background:none;padding:0">
            <svg class="diag" viewBox="0 0 920 410" role="img" aria-label="Horizontal bars: backend pytest 3,678 tests, website Vitest 2,703, website Playwright 448, phone app Jest 961, phone app Playwright flows 32.">${bars}</svg>
          </div>
          <figcaption><b>Fig. 18</b> · Automated tests counted on the merged code of 20 October 2026: 7,822 in all. <span class="r">Report, Table 2.1, §5.2</span></figcaption>
        </figure>
        <div class="stack">
          <article class="card tint" data-build="2">
            <p class="lab">Guarantee tests, one per hard rule, across the whole API</p>
            <ul class="facts tight">
              <li>No public answer carries a full phone number; no route lists reported people.</li>
              <li>Evidence access matches its table, down to the 404; no GET route accepts a phone number.</li>
              <li>No AI code sets an outcome or a sanction; no store answer carries the score.</li>
            </ul>
          </article>
          <article class="card tint" data-build="3">
            <p class="lab">Failure crawl and continuous integration</p>
            <ul class="facts tight">
              <li><b>111 pages × 4 ways</b> (503, no network, a 4 s delay, 429) = <b>444 checks</b>; the app's 94 screens pass the four ways too.</li>
              <li>A CI workflow is set up for every push (ruff, unit, integration on PostgreSQL, Redis and SeaweedFS, pnpm check, nightly e2e); <b>it had not yet run on GitHub on 20 October</b>.</li>
            </ul>
          </article>
        </div>
      </div>
      <footer class="foot"><span class="cite">[48] pytest · [49] Vitest · [50] Jest · [47] Playwright · [25] GitHub Actions</span><span class="ref">Report, §2.5.3, §5.2 Offline Copy and Failure States</span></footer>
    `,
  });
})();
