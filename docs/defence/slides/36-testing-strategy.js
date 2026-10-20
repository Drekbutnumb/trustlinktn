document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-q" id="q11" data-label="Testing strategy" data-part="5" data-time="0" data-appendix>
  <p class="eyebrow mono sr"><span class="idx">Q11</span>Appendix · Testing</p>
  <h2 class="sr" data-vt="q11">Testing strategy in detail?</h2>
  <div class="tst sr">
    <ul class="qlist">
      <li><span class="mono">Every service</span>The normal case, each permission case and each error code.</li>
      <li><span class="mono">Guarantee tests</span>One per hard rule, across the whole API.</li>
      <li><span class="mono">End to end</span>448 tests in a real browser, real backend, demo seed; every page also under 503, no network, a 4 s delay and 429.</li>
      <li><span class="mono">Performance</span>A test fails when a demo route exceeds its SQL budget; the same probes run at 50×.</li>
      <li><span class="mono">Before a commit</span>The real exit code, not the last line of output.</li>
    </ul>
    <article class="panel gt">
      <p class="mono lab">Examples of guarantee tests</p>
      <ul class="dod"><li>No public answer carries a full phone number</li><li>No route lists reported people</li><li>Evidence access matches its table, down to the 404</li><li>No AI code sets an outcome or a sanction</li><li>No GET route accepts a phone number</li><li>No store answer carries the score</li></ul>
    </article>
  </div>
  <button type="button" class="backlink mono" data-go="qa"><svg class="li"><use href="#i-back"/></svg>All questions</button>
  <aside class="notes">Testing has layers. Every service has tests for the normal case, each permission and each error code. Each hard rule has a guarantee test that runs across the whole API: for example, no public answer carries a full phone number, no route lists reported people, and no AI code sets an outcome. Four hundred forty-eight end-to-end tests run in a real browser on the real backend with the demo seed; a failure crawl also opens every page while the API answers 503, the network is down, answers take four seconds, or the API answers 429, and each page must show a message with a retry button. A test fails when a demo route exceeds its SQL budget, and the same probes run on the world fifty times the demo data. A CI workflow runs the checks on every push. And before every commit I check the real exit code.</aside>
</section>
`);
