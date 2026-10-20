Deck.slide({
  id: "q11",
  title: "Q11 · Testing strategy",
  part: "Appendix",
  time: 0,
  notes: `Testing has layers. Every service has tests for the normal case, each permission case and each error code. Each hard rule has a guarantee test that runs across the whole API. Four hundred forty-eight end-to-end tests run in a real browser on the real backend with the demo seed; a failure crawl opens every page while the API answers 503, the network is down, answers take four seconds, or the API answers 429, and each page must show a message with a retry button. A test fails when a demo route exceeds its SQL budget, and the same probes run at fifty times the demo data. The AI module alone has twenty-three test files with one hundred eighty-nine test functions, and the abuse lab's seven attacks run as fifteen tests. Before every commit I check the real exit code, not the last line of the output.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>Q11</b>Appendix · Testing</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>Testing in layers: every service, every rule, every page, every budget.</h2>
    <div class="cols-3-2 fill">
      <dl class="kv wide" data-build="1">
        <div><dt>Every service</dt><dd>The normal case, each permission case and each error code; the tests arrive in the same change as the service.</dd></div>
        <div><dt>Guarantee tests</dt><dd>One per hard rule, run across the whole API, signed out or as an unrelated account.</dd></div>
        <div><dt>End to end</dt><dd><b>448 tests</b> in a real browser, real backend, demo seed; the failure crawl opens 111 pages under 503, no network, a 4 s delay and 429.</dd></div>
        <div><dt>Performance</dt><dd>A test fails when a demo route exceeds its SQL-statement budget; the same probes run at 50×; a page-weight budget on the website build.</dd></div>
        <div><dt>Before a commit</dt><dd>The real exit code, not the last line of the output; ruff, then pytest.</dd></div>
      </dl>
      <article class="card tint" data-build="2">
        <p class="lab">By the numbers, 20 October 2026</p>
        <ul class="facts tight">
          <li>Backend <b>3,678</b> (784 unit, 2,894 integration).</li>
          <li>Website <b>2,703</b> unit, <b>448</b> end to end.</li>
          <li>Phone app <b>961</b> unit (78 suites), <b>32</b> flows.</li>
          <li>AI module: 23 test files, 189 test functions.</li>
          <li>Abuse lab: 7 attacks as 15 tests.</li>
          <li>Production guard: 12 tests.</li>
        </ul>
      </article>
    </div>
    <footer class="foot"><span class="cite">[48] pytest · [49] Vitest · [50] Jest · [47] Playwright · Report, Table 2.1, §4.2 Conclusion, §5.2</span><span class="back" data-go="qa">All questions</span></footer>
  `,
});
