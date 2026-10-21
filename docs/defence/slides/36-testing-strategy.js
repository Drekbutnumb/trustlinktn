document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-q" id="q11" data-label="Testing strategy" data-part="5" data-time="0" data-appendix>
  <style>
    #q11 .tst{grid-template-columns:1fr 680px;gap:48px;margin-top:0}
    #q11 .tst .qlist{margin-top:26px}
    #q11 .tst .qlist li{grid-template-columns:56px 200px 1fr;gap:18px;align-items:center;padding:19px 0;font-size:25px;line-height:1.32}
    #q11 .tst .qlist li .ico{width:56px;height:56px;border-radius:15px}
    #q11 .tst .qlist li .ico svg{width:30px;height:30px}
    #q11 .tst .qlist li .mono{font-size:22px;line-height:1.3}
    #q11 .tst .gt{margin-top:26px;padding:24px 28px 26px}
    #q11 .tst .gt .hd{display:flex;align-items:center;justify-content:space-between;gap:16px;padding-bottom:16px;border-bottom:1px solid var(--hair2)}
    #q11 .tst .gt .lab{font-size:22px;color:var(--soft)}
    #q11 .tst .gt ul{margin-top:12px;gap:0}
    #q11 .tst .gt ul li{display:grid;grid-template-columns:36px 1fr;gap:16px;align-items:center;padding:11px 0;font-size:24px;line-height:1.3;color:var(--text)}
    #q11 .tst .gt ul li::before{display:none}
    #q11 .tst .gt ul li .tk{display:grid;place-items:center;width:34px;height:34px;border-radius:9px;border:2px solid var(--ui-line-hi);background:var(--ui-input);transition:background-color .3s,border-color .3s}
    #q11 .tst .gt ul li .tk svg{width:22px;height:22px;fill:none;stroke:var(--ui-on-ink);stroke-width:3;stroke-linecap:round;stroke-linejoin:round;opacity:0;transform:scale(.6);transition:opacity .25s,transform .3s var(--ease)}
    #q11 .tst .gt ul li.ok .tk{background:var(--ui-ink);border-color:var(--ui-ink)}
    #q11 .tst .gt ul li.ok .tk svg{opacity:1;transform:none}
    #q11 .tst .gt .ex{font-family:var(--fm);font-weight:500;font-size:24px;padding:3px 16px;border-radius:999px;border:1px solid var(--ui-line-hi);color:var(--ui-muted);white-space:nowrap;transition:color .4s,border-color .4s}
    #q11 .tst .gt.done .ex{color:var(--red-text);border-color:var(--red)}
    @media (prefers-reduced-motion:reduce){#q11 .tst .gt ul li .tk,#q11 .tst .gt ul li .tk svg{transition:none}}
  </style>
  <p class="eyebrow mono sr"><span class="idx">Q11</span>Appendix · Testing</p>
  <h2 class="sr" data-vt="q11">Testing strategy in detail?</h2>
  <div class="tst ui">
    <ul class="qlist sr">
      <li><span class="ico"><svg><use href="#i-check"/></svg></span><span class="mono">Every service</span>The normal case, each permission case and each error code.</li>
      <li><span class="ico"><svg><use href="#i-shield"/></svg></span><span class="mono">Guarantee tests</span>One per hard rule, across the whole API.</li>
      <li><span class="ico"><svg><use href="#i-globe"/></svg></span><span class="mono">End to end</span>448 tests in a real browser, real backend, demo seed; every page also under 503, no network, a 4 s delay and 429.</li>
      <li><span class="ico"><svg><use href="#i-clock"/></svg></span><span class="mono">Performance</span>A test fails when a demo route exceeds its SQL budget; the same probes run at 50×.</li>
      <li><span class="ico"><svg><use href="#i-doc"/></svg></span><span class="mono">Before a commit</span>The real exit code, not the last line of output.</li>
    </ul>
    <article class="panel gt b done" data-step="1">
      <div class="hd"><p class="mono lab">Examples of guarantee tests</p><span class="ex mono">exit 0</span></div>
      <ul class="dod"><li class="ok"><span class="tk"><svg><use href="#i-check"/></svg></span>No public answer carries a full phone number</li><li class="ok"><span class="tk"><svg><use href="#i-check"/></svg></span>No route lists reported people</li><li class="ok"><span class="tk"><svg><use href="#i-check"/></svg></span>Evidence access matches its table, down to the 404</li><li class="ok"><span class="tk"><svg><use href="#i-check"/></svg></span>No AI code sets an outcome or a sanction</li><li class="ok"><span class="tk"><svg><use href="#i-check"/></svg></span>No GET route accepts a phone number</li><li class="ok"><span class="tk"><svg><use href="#i-check"/></svg></span>No store answer carries the score</li></ul>
    </article>
  </div>
  <button type="button" class="backlink mono" data-go="qa"><svg class="li"><use href="#i-back"/></svg>All questions</button>
  <aside class="notes">Testing has layers. Every service has tests for the normal case, each permission and each error code. Each hard rule has a guarantee test that runs across the whole API: for example, no public answer carries a full phone number, no route lists reported people, and no AI code sets an outcome. Four hundred forty-eight end-to-end tests run in a real browser on the real backend with the demo seed; a failure crawl also opens every page while the API answers 503, the network is down, answers take four seconds, or the API answers 429, and each page must show a message with a retry button. A test fails when a demo route exceeds its SQL budget, and the same probes run on the world fifty times the demo data. A CI workflow runs the checks on every push. And before every commit I check the real exit code.</aside>
</section>
`);
(() => {
  const slide = document.currentScript.previousElementSibling;
  const panel = slide.querySelector(".gt");
  const rows = [...slide.querySelectorAll(".gt ul li")];
  const paint = (on) => {
    rows.forEach((r) => r.classList.toggle("ok", on));
    panel.classList.toggle("done", on);
  };
  TLUI.seq(slide, [
    {
      settle(on) { paint(on); },
      async play(ctx) {
        if (!(await ctx.wait(700))) return;
        for (const r of rows) {
          r.classList.add("ok");
          if (!(await ctx.wait(330))) return;
        }
        panel.classList.add("done");
      },
    },
  ]);
})();
