Deck.slide({
  id: "q10",
  class: "s-q",
  title: "Q10 · Testing strategy",
  part: "Appendix · Questions",
  time: 0,
  notes: `Testing has layers. Every service has tests for the normal case, each permission and each error code. Each hard rule has a guarantee test that runs across the whole API: for example, no public answer carries a full phone number, no route lists reported people, and no AI code sets an outcome. Four hundred forty-eight end-to-end tests run in a real browser on the real backend with the demo seed; a failure crawl also opens every page, one hundred eleven pages and four hundred forty-four checks, while the API answers 503, the network is down, answers take four seconds, or the API answers 429, and each page must show a message with a retry button. A test fails when a demo route exceeds its SQL budget, and the same probes run on the world fifty times the demo data. A CI workflow is set up for every push, but it had not run on GitHub on the twentieth of October. And before every commit I check the real exit code.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Q10</span>Appendix · testing</p>
    <h2>Testing strategy in detail?</h2>
    <div class="two">
      <ul class="qlist tight">
        <li><span>Every service</span><p>The normal case, each permission case and each error code.</p></li>
        <li><span>Guarantee tests</span><p>One per hard rule, across the whole API.</p></li>
        <li><span>End to end</span><p>448 tests in a real browser on the real backend with the demo seed; a failure crawl: 111 pages, 444 checks (503, no network, 4 s delay, 429).</p></li>
        <li><span>Performance</span><p>A test fails when a demo route exceeds its SQL budget; the same probes run at 50×.</p></li>
        <li><span>CI</span><p>A workflow for every push: ruff, unit and integration tests on real services, website and app checks. Set up; not run on GitHub on 20 October.</p></li>
      </ul>
      <article class="card flat">
        <p class="k">Examples of guarantee tests</p>
        <ul class="list check">
          <li>No public answer carries a full phone number</li>
          <li>No route lists reported people</li>
          <li>Evidence access matches its table, down to the 404</li>
          <li>No AI code sets an outcome or a sanction</li>
          <li>No GET route accepts a phone number</li>
          <li>No store answer carries the score</li>
        </ul>
      </article>
    </div>
    <button type="button" class="back" data-go="qa">All questions</button>
  `,
});
