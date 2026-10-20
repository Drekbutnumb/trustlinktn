Deck.slide({
  id: "tests",
  class: "s-tests",
  title: "The testing pyramid",
  part: "Quality",
  time: 70,
  notes: `Every part is covered by automated tests, all passing on the merged code of the twentieth of October. The base of the pyramid: four thousand four hundred forty-eight unit tests, seven hundred eighty-four in the backend, two thousand seven hundred and three in the website and nine hundred sixty-one in the phone app, in seventy-eight suites. The middle: two thousand eight hundred ninety-four integration tests against a real PostgreSQL, Redis and SeaweedFS. The top: four hundred forty-eight end-to-end tests in a real browser, on the real backend with the demo data, at desktop and phone size and through the guide, plus thirty-two flows of the app on its web build. Seven thousand eight hundred twenty-two tests in all.

Beyond the counts: each hard rule has a guarantee test that runs across the whole API. A failure crawl opens the one hundred eleven pages of the website while the API answers 503, the network fails, answers take four seconds, or the API answers 429: four hundred forty-four checks, each page must show a message and a retry button. The abuse lab runs seven attacks through the real services: a ring of accounts on one device, a reused receipt, a label word, number probing, injected instructions, a store answering for another, and deleting a claim. All seven are stopped, and the same scenarios run as fifteen tests. And a test fails when a demo route exceeds its budget of SQL statements, also at fifty times the demo data. Before any commit, I read the real exit code of the tests, not the last line of output.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">15</span>Quality</p>
    <h2>7,822 automated tests, all passing on 20 October 2026.</h2>
    <div class="cols-3-2 fill">
      <figure class="bp fill">
        <svg viewBox="0 0 1000 640" preserveAspectRatio="xMidYMin meet" role="img" aria-label="Testing pyramid: 480 end-to-end tests at the top, 2,894 integration tests in the middle, 4,448 unit tests at the base; 7,822 in all.">
          <g data-build="3"><path class="box red" d="M360 30 L470 230 H250 Z"/><text class="t" x="360" y="178" text-anchor="middle">480</text><text class="s" x="360" y="208" text-anchor="middle">end to end</text></g>
          <g data-build="2"><path class="box" d="M242 244 H478 L580 430 H140 Z"/><text class="t big" x="360" y="340" text-anchor="middle">2,894</text><text class="s" x="360" y="376" text-anchor="middle">integration</text></g>
          <g data-build="1"><path class="box" d="M132 444 H588 L690 630 H30 Z"/><text class="t big" x="360" y="540" text-anchor="middle">4,448</text><text class="s" x="360" y="576" text-anchor="middle">unit</text></g>
          <g data-build="3"><path class="dimline" d="M712 30 H728 M728 30 V230 M712 230 H728"/><text class="fg" x="744" y="90">448 · website</text><text class="s" x="744" y="120">Playwright, a real</text><text class="s" x="744" y="146">browser, real API</text><text class="fg" x="744" y="186">32 · app flows</text><text class="s" x="744" y="212">on its web build</text></g>
          <g data-build="2"><path class="dimline" d="M712 244 H728 M728 244 V430 M712 430 H728"/><text class="fg" x="744" y="300">2,894 · backend</text><text class="s" x="744" y="330">pytest, against a</text><text class="s" x="744" y="356">real PostgreSQL,</text><text class="s" x="744" y="382">Redis, SeaweedFS</text></g>
          <g data-build="1"><path class="dimline" d="M712 444 H728 M728 444 V630 M712 630 H728"/><text class="fg" x="744" y="500">784 · backend</text><text class="fg" x="744" y="536">2,703 · website</text><text class="fg" x="744" y="572">961 · phone app</text><text class="s" x="744" y="600">78 Jest suites</text></g>
        </svg>
      </figure>
      <div class="side stack sm">
        <article class="card" data-build="4"><h4>Guarantee tests</h4><p>One per hard rule, across the whole API: no public answer carries a full number, no route lists reported people, no AI code sets an outcome, no store answer carries the score.</p></article>
        <article class="card" data-build="4"><h4>Failure crawl</h4><p>111 pages, each opened four ways: 503, no network, a 4 s delay, 429. 444 checks on the production build, 8 minutes. The app: 94 screens.</p></article>
        <article class="card" data-build="5"><h4>Abuse lab</h4><p>7 attacks through the real services, rolled back after: all 7 stopped; the same scenarios run as 15 tests.</p></article>
        <article class="card" data-build="5"><h4>Budgets</h4><p>A test fails when a demo route exceeds its SQL budget, also at 50× the demo data.</p></article>
      </div>
    </div>
  `,
});
