document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-q s-ops" id="q15" data-label="Scale, CI, offline" data-part="5" data-time="0" data-appendix>
  <style>
    #q15 .ops3{gap:22px;margin-top:28px}
    #q15 .ops3 .panel{padding:20px 22px 22px;transition:opacity .6s var(--ease),transform 1s var(--ease)}
    #q15 .ops3 .lab{padding-bottom:12px;font-size:22px}
    #q15 .t4{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-top:14px}
    #q15 .t4 div{padding:7px 8px 8px;border:1px solid var(--ui-line);border-radius:14px;background:var(--ui-panel)}
    #q15 .t4 b{display:block;font-family:var(--fd);font-weight:600;font-size:29px;line-height:1.1;letter-spacing:-.02em;color:var(--ui-text);font-variant-numeric:tabular-nums}
    #q15 .t4 span{display:block;font-size:22px;line-height:1.2;margin-top:2px;color:var(--ui-muted)}
    #q15 .dbn{margin-top:8px;font-size:22px;color:var(--faint)}
    #q15 .scans{display:flex;align-items:center;gap:12px;margin-top:14px}
    #q15 .scans b{font-family:var(--fd);font-weight:600;font-size:46px;line-height:1;letter-spacing:.02em}
    #q15 .scans b.fr{color:var(--faint)}
    #q15 .scans b.to{color:var(--red-text)}
    #q15 .scans i{font-style:normal;font-family:var(--fm);font-size:30px;color:var(--faint)}
    #q15 .scans span{font-size:22px;line-height:1.25;color:var(--muted)}
    #q15 .otab{margin-top:10px}
    #q15 .otab thead th{padding-bottom:6px}
    #q15 .otab th,#q15 .otab td{padding:7px 8px}
    #q15 .otab tbody th{vertical-align:top;font-size:24px;padding-top:8px;padding-bottom:8px}
    #q15 .otab td.n{font-family:var(--fm);font-weight:500;font-size:26px;vertical-align:top;padding-top:9px}
    #q15 .otab td.n:last-child{color:var(--red-text)}
    #q15 .otab .bb{position:relative;display:block;height:7px;margin-top:6px}
    #q15 .otab .bb i{position:absolute;left:0;top:0;display:block;height:7px;border-radius:4px;width:0;transition:width .9s var(--ease)}
    #q15 .otab .bb .a{background:var(--hair2)}
    #q15 .otab .bb .r{background:var(--red)}
    #q15 .panel.on .otab .bb i{width:var(--w)}
    #q15 .ci{position:relative;margin-top:14px;display:flex;flex-direction:column;gap:0;list-style:none}
    #q15 .ci::before{content:"";position:absolute;left:17px;top:20px;bottom:20px;width:2px;background:var(--hair2)}
    #q15 .ci li{position:relative;display:grid;grid-template-columns:36px 1fr;column-gap:16px;align-items:center;padding:7px 0;font-size:23px;line-height:1.3;color:var(--soft)}
    #q15 .ci li::before{display:none}
    #q15 .ci li .nd{position:relative;z-index:1;display:grid;place-items:center;width:36px;height:36px;border-radius:50%;border:2px solid var(--hair2);background:var(--panel-solid);font-size:22px;line-height:1;letter-spacing:0;color:var(--soft);transition:background-color .3s,border-color .3s,color .3s}
    #q15 .ci li.cur .nd{background:var(--red);border-color:var(--red);color:#fff}
    #q15 .prod{display:flex;align-items:flex-start;gap:12px;margin-top:12px}
    #q15 .prod svg{flex:none;width:26px;height:26px;margin-top:4px;fill:none;stroke:var(--red-text);stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
    #q15 .prod p{margin:0}
    #q15 .ui-offline{margin-top:14px;padding:10px 14px;gap:12px}
    #q15 .ui-offline b{font-size:22px;letter-spacing:-.01em}
    #q15 .nk{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
    #q15 .nk .ui-chip{font-size:22px;padding:4px 14px}
    #q15 .nk .ui-chip svg{stroke:var(--red-text)}
    #q15 .qfoot{margin-top:22px;padding-top:16px;font-size:26px}
    @media (prefers-reduced-motion:reduce){#q15 .otab .bb i,#q15 .ci li .nd{transition:none}}
  </style>
  <p class="eyebrow mono sr"><span class="idx">Q15</span>Appendix · Engineering</p>
  <h2 class="sr" data-vt="q15">Scale, CI and a phone without network?</h2>
  <div class="ops3 ui">
    <article class="panel b" data-step="1">
      <p class="mono lab" style="display:flex;align-items:center"><svg class="li"><use href="#i-server"/></svg>50× the demo data<span class="tagdemo" style="margin-left:auto">own database</span></p>
      <div class="t4"><div><b data-fx="count" data-to="60000">60,000</b><span>orders</span></div><div><b data-fx="count" data-to="20000">20,000</b><span>claims</span></div><div><b data-fx="count" data-to="50000">50,000</b><span>posts</span></div><div><b data-fx="count" data-to="50000">50,000</b><span>comments</span></div></div>
      <div class="scans"><b class="fr">16</b><i>→</i><b class="to">4</b><span>sequential scans of big tables<br>EXPLAIN on 25 routes<br>migration 0064</span></div>
      <table class="otab">
        <thead><tr><th class="mono" scope="col">p95, 21 runs</th><th class="mono n" scope="col">Before</th><th class="mono n" scope="col">After</th></tr></thead>
        <tbody>
          <tr><th scope="row">Search<span class="bb"><i class="a" style="--w:100%"></i><i class="r" style="--w:17.7%"></i></span></th><td class="n">795 ms</td><td class="n">141 ms</td></tr>
          <tr><th scope="row">A store's deadlines<span class="bb"><i class="a" style="--w:47%"></i><i class="r" style="--w:3%"></i></span></th><td class="n">374 ms</td><td class="n">24 ms</td></tr>
          <tr><th scope="row">A store's “À vous”<span class="bb"><i class="a" style="--w:12.1%"></i><i class="r" style="--w:4.3%"></i></span></th><td class="n">96 ms</td><td class="n">34 ms</td></tr>
          <tr><th scope="row">Public store page<span class="bb"><i class="a" style="--w:14.5%"></i><i class="r" style="--w:10.1%"></i></span></th><td class="n">115 ms</td><td class="n">80 ms</td></tr>
        </tbody>
      </table>
    </article>
    <article class="panel b" data-step="2">
      <p class="mono lab"><svg class="li"><use href="#i-check"/></svg>A CI workflow for every push</p>
      <ul class="ci">
        <li><span class="nd mono">1</span>ruff and the backend unit tests</li>
        <li><span class="nd mono">2</span>Integration tests on PostgreSQL 18 with pgvector, Redis 8 and SeaweedFS</li>
        <li><span class="nd mono">3</span>Website: typecheck, lint, unit tests, build, page budget</li>
        <li><span class="nd mono">4</span>Phone app: typecheck, lint, unit tests</li>
        <li><span class="nd mono">5</span>End-to-end every night; the report is kept when it fails</li>
      </ul>
      <div class="prod"><svg viewBox="0 0 24 24"><use href="#i-lock"/></svg><p class="otxt">With APP_ENV=prod, the API refuses to start on demo settings and names each problem.</p></div>
    </article>
    <article class="panel b" data-step="3">
      <p class="mono lab"><svg class="li"><use href="#i-phone"/></svg>The phone, at the door</p>
      <p class="otxt">Her orders, each store's public facts, her checks and Mes litiges, from the last copy, only when the network dropped.</p>
      <div class="ui-offline"><svg viewBox="0 0 24 24"><use href="#i-clock"/></svg><div><b>Hors ligne · données du <span style="white-space:nowrap">19/10 à 14:02</span></b><small>Les actions reviennent avec le réseau.</small></div></div>
      <p class="otxt">Actions off. App-private storage, deleted at sign-out, on an account switch, or with one switch.</p>
      <p class="otxt"><b>Never kept:</b></p>
      <div class="nk"><span class="ui-chip"><svg><use href="#i-lock"/></svg>a store's view of a buyer</span><span class="ui-chip"><svg><use href="#i-lock"/></svg>phone lookups</span><span class="ui-chip"><svg><use href="#i-lock"/></svg>evidence</span><span class="ui-chip"><svg><use href="#i-lock"/></svg>staff screens</span></div>
    </article>
  </div>
  <p class="qfoot sr">One command is written to start the whole stack from production images, non-root (validated, not built yet): <span class="mono">docker compose --profile full up -d --build</span></p>
  <button type="button" class="backlink mono" data-go="qa"><svg class="li"><use href="#i-back"/></svg>All questions</button>
  <aside class="notes">Three engineering answers. Scale: a generator builds a world fifty times the demo data in its own database, with sixty thousand orders, twenty thousand claims and fifty thousand posts and comments. EXPLAIN on twenty-five routes found sixteen sequential scans of big tables; after migration 0064 and batched reads, four are left. Search went from seven hundred ninety-five to one hundred forty-one milliseconds at the ninety-fifth percentile, and a store's deadlines from three hundred seventy-four to twenty-four. Second, a CI workflow is set up for every push and pull request: ruff, the backend unit tests, the integration tests against real PostgreSQL, Redis and SeaweedFS containers, the website and app checks, the website build and its page budget, and the end-to-end suite every night. With APP_ENV set to prod, the API refuses to start with demo settings. Third, the phone app at the door: payment is cash on delivery, and the signal is often weak. The app keeps the last copy of the buyer's own orders, the stores' public facts, her checks and her disputes, and shows it only when the network has dropped, with the date of the copy and every action off. It is deleted at sign-out and on an account switch, and it never keeps a store's view of a buyer, whose every display must stay logged.</aside>
</section>
`);
(() => {
  const slide = document.currentScript.previousElementSibling;
  const rows = [...slide.querySelectorAll(".ci li")];
  const clear = () => rows.forEach((r) => r.classList.remove("cur"));
  TLUI.seq(slide, [
    { settle() { return; } },
    {
      settle() { clear(); },
      async play(ctx) {
        if (!(await ctx.wait(650))) return;
        for (const r of rows) {
          clear();
          r.classList.add("cur");
          if (!(await ctx.wait(360))) return;
        }
        clear();
      },
    },
    { settle() { return; } },
  ]);
})();
