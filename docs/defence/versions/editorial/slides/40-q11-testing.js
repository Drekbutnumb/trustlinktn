Deck.slide({
  id: "q11",
  class: "s-q",
  title: "Q11 · Testing strategy",
  part: "Appendix",
  time: 0,
  notes: `Testing has layers. Every service has tests for the normal case, each permission and each error code. Each hard rule has a guarantee test that runs across the whole API: for example, no public answer carries a full phone number, no route lists reported people, and no AI code sets an outcome.

Four hundred forty-eight end-to-end tests run in a real browser on the real backend with the demo seed; a failure crawl also opens every page while the API answers 503, the network is down, answers take four seconds, or the API answers 429. A test fails when a demo route exceeds its SQL budget, and the same probes run on the world fifty times the demo data. Before every commit I check the real exit code, not the last line of output.`,
  html: String.raw`
    <header class="mast"><span><b class="n">Q11</b>Appendix · Testing</span><span class="brand">TrustLink<b>TN</b></span></header>
    <h2 class="head">Testing strategy <em>in detail</em>?</h2>
    <button type="button" class="back" data-go="qa">All questions</button>
    <div class="g fill">
      <ul class="qlist c7">
        <li data-build="1"><span class="k">Every service</span><span>The normal case, each permission case and each error code.</span></li>
        <li data-build="1"><span class="k">Guarantee tests</span><span>One per hard rule, across the whole API.</span></li>
        <li data-build="2"><span class="k">End to end</span><span>448 tests in a real browser, real backend, demo seed; every page also under 503, no network, a 4 s delay and 429.</span></li>
        <li data-build="2"><span class="k">Performance</span><span>A test fails when a demo route exceeds its SQL budget; the same probes run at 50×.</span></li>
        <li data-build="3"><span class="k">Before a commit</span><span>The real exit code, not the last line of output.</span></li>
      </ul>
      <div class="c5" data-build="2">
        <p class="cap" style="margin-bottom:10px">Examples of guarantee tests</p>
        <ul class="qlist">
          <li style="grid-template-columns:1fr;padding:11px 0"><span>No public answer carries a full phone number</span></li>
          <li style="grid-template-columns:1fr;padding:11px 0"><span>No route lists reported people</span></li>
          <li style="grid-template-columns:1fr;padding:11px 0"><span>Evidence access matches its table, down to the 404</span></li>
          <li style="grid-template-columns:1fr;padding:11px 0"><span>No AI code sets an outcome or a sanction</span></li>
          <li style="grid-template-columns:1fr;padding:11px 0"><span>No GET route accepts a phone number</span></li>
          <li style="grid-template-columns:1fr;padding:11px 0"><span>No store answer carries the score</span></li>
        </ul>
      </div>
    </div>
    <p class="src"><span>Source: report, Chapters 1, 3 and 5 · Methodology, guarantee tests, failure crawl</span><span>7,822 automated tests on 20 October 2026</span></p>
  `,
});
