document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-results" data-label="Quality" data-part="3" data-time="45">
  <p class="eyebrow mono sr"><span class="idx">20</span>Quality</p>
  <h2 class="sr">Every rule is guarded by a test.</h2>
  <div class="metrics">
    <article class="metric b" data-step="1" style="--c:var(--m1)"><i class="rule2"></i><p class="mono lab">Backend · pytest</p><p class="big"><span data-fx="count" data-to="3678">3,678</span></p><p class="what">784 unit and 2,894 integration tests. One guarantee test per rule.</p></article>
    <article class="metric b" data-step="2" style="--c:var(--m2)"><i class="rule2"></i><p class="mono lab">Website · Vitest</p><p class="big"><span data-fx="count" data-to="2703">2,703</span></p><p class="what">Every feature ships with its tests.</p></article>
    <article class="metric b" data-step="3" style="--c:var(--m3)"><i class="rule2"></i><p class="mono lab">End-to-end · Playwright</p><p class="big"><span data-fx="count" data-to="448">448</span></p><p class="what">A real browser, the real backend, the demo data. Desktop, phone and guide.</p></article>
    <article class="metric b" data-step="4" style="--c:var(--m4)"><i class="rule2"></i><p class="mono lab">Phone app · Jest</p><p class="big"><span data-fx="count" data-to="961">961</span><small>+ 32</small></p><p class="what">961 unit tests in 78 suites, and 32 flows on the app's web build.</p></article>
  </div>
  <div class="band">
    <p class="allline mono"><i></i>Each dot is one test · all passing on 20 October 2026</p>
    <p class="total"><span class="mono lab">Automated tests</span><strong data-total="0|3678|6381|6829|7822">7,822</strong></p>
    <canvas class="matrix-dots" data-matrix="3678,2703,448,993" data-rows="22" data-gap="2" aria-hidden="true"></canvas>
    <div class="seglabels" aria-hidden="true">
      <div data-suite="0"><b>pytest</b><span>3,678</span></div>
      <div data-suite="1"><b>vitest</b><span>2,703</span></div>
      <div data-suite="2"><b>e2e</b><span>448</span></div>
      <div data-suite="3"><b>app</b><span>961 + 32</span></div>
    </div>
  </div>
  <aside class="notes">Every part is covered by automated tests, all passing on the merged code of the twentieth of October. Three thousand six hundred seventy-eight backend tests: seven hundred eighty-four unit tests and two thousand eight hundred ninety-four integration tests on a real database. Two thousand seven hundred and three unit tests for the website, and four hundred forty-eight end-to-end tests in a real browser, on the real backend with the demo data, at desktop and phone size and through the guide. And for the phone app, nine hundred sixty-one unit tests and thirty-two flows on its web build. Each dot here is one test: seven thousand eight hundred twenty-two in total. Each hard rule has its own guarantee test that runs across the whole API.</aside>
</section>
`);
