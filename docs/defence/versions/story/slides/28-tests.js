Deck.slide({
  id: "tests",
  class: "s-tests",
  title: "The proof: tests",
  part: "Epilogue · Behind the story",
  time: 45,
  notes: `What was measured, first the tests. Every part is covered by automated tests, all passing on the merged code of the twentieth of October 2026.

Three thousand six hundred seventy-eight backend tests: seven hundred eighty-four unit tests and two thousand eight hundred ninety-four integration tests on a real database. Two thousand seven hundred and three unit tests for the website, and four hundred forty-eight end-to-end tests in a real browser, on the real backend with the demo data, at desktop and phone size and through the guide. For the phone app, nine hundred sixty-one unit tests and thirty-two flows on its web build. Seven thousand eight hundred twenty-two in all.

Each hard rule has its own guarantee test that runs across the whole API: no public answer carries a full phone number, no route lists reported people, no AI code sets an outcome or a sanction, no store answer carries the score.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Epilogue</span>The proof · tests</p>
    <h2>Every rule is guarded by a test.</h2>
    <div class="metrics">
      <article class="card flat metric" data-build="1"><span class="k">Backend · pytest</span><span class="n">3,678</span><p>784 unit and 2,894 integration tests on a real database.</p></article>
      <article class="card flat metric" data-build="2"><span class="k">Website · Vitest</span><span class="n">2,703</span><p>Every feature ships with its unit tests.</p></article>
      <article class="card flat metric" data-build="3"><span class="k">End-to-end · Playwright</span><span class="n">448</span><p>A real browser, the real backend, the demo data.</p></article>
      <article class="card flat metric" data-build="4"><span class="k">Phone app · Jest</span><span class="n">961<small>+ 32</small></span><p>961 unit tests, and 32 flows on the app's web build.</p></article>
    </div>
    <div class="band" data-build="5">
      <div class="stat total"><span class="num">7,822</span><span class="lab">automated tests, all passing on the merged code of 20 October 2026</span></div>
      <div>
        <div class="bar" aria-hidden="true"><i style="flex:3678;background:var(--red)"></i><i style="flex:2703;background:var(--chart-2)"></i><i style="flex:448;background:var(--chart-3)"></i><i style="flex:993;background:var(--chart-4)"></i></div>
        <p class="legend"><span><i style="background:var(--red)"></i><b>pytest</b> 3,678</span><span><i style="background:var(--chart-2)"></i><b>vitest</b> 2,703</span><span><i style="background:var(--chart-3)"></i><b>e2e</b> 448</span><span><i style="background:var(--chart-4)"></i><b>app</b> 961 + 32</span></p>
      </div>
    </div>
    <p class="foot" data-build="5"><span>One guarantee test per hard rule, across the whole API</span><span>backend 3,678 · website 2,703 + 448 · app 961 + 32</span></p>
  `,
});
