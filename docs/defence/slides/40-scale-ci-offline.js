document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-q s-ops" id="q15" data-label="Scale, CI, offline" data-part="5" data-time="0" data-appendix>
  <p class="eyebrow mono sr"><span class="idx">Q15</span>Appendix · Engineering</p>
  <h2 class="sr" data-vt="q15">Scale, CI and a phone without network?</h2>
  <div class="ops3 sr">
    <article class="panel">
      <p class="mono lab"><svg class="li"><use href="#i-server"/></svg>50× the demo data</p>
      <p class="otxt">In its own database: 60,000 orders, 20,000 claims, 50,000 posts, 50,000 comments.</p>
      <p class="otxt">EXPLAIN on 25 routes: 16 sequential scans of big tables, 4 after the fixes (migration 0064).</p>
      <table class="otab">
        <thead><tr><th class="mono" scope="col">p95, 21 runs</th><th class="mono n" scope="col">Before</th><th class="mono n" scope="col">After</th></tr></thead>
        <tbody>
          <tr><th scope="row">Search</th><td class="n">795 ms</td><td class="n">141 ms</td></tr>
          <tr><th scope="row">A store's deadlines</th><td class="n">374 ms</td><td class="n">24 ms</td></tr>
          <tr><th scope="row">A store's “À vous”</th><td class="n">96 ms</td><td class="n">34 ms</td></tr>
          <tr><th scope="row">Public store page</th><td class="n">115 ms</td><td class="n">80 ms</td></tr>
        </tbody>
      </table>
    </article>
    <article class="panel">
      <p class="mono lab"><svg class="li"><use href="#i-check"/></svg>A CI workflow for every push</p>
      <ul class="dod">
        <li>ruff and the backend unit tests</li>
        <li>Integration tests on PostgreSQL 18 with pgvector, Redis 8 and SeaweedFS</li>
        <li>Website: typecheck, lint, unit tests, build, page budget</li>
        <li>Phone app: typecheck, lint, unit tests</li>
        <li>End-to-end every night; the report is kept when it fails</li>
      </ul>
      <p class="otxt">With APP_ENV=prod, the API refuses to start on demo settings and names each problem.</p>
    </article>
    <article class="panel">
      <p class="mono lab"><svg class="li"><use href="#i-phone"/></svg>The phone, at the door</p>
      <p class="otxt">Her orders, each store's public facts, her checks and Mes litiges, from the last copy, only when the network dropped.</p>
      <p class="oband">Hors ligne · données du 19/10 à 14:02</p>
      <p class="otxt">Actions off. App-private storage, deleted at sign-out, on an account switch, or with one switch.</p>
      <p class="otxt"><b>Never kept:</b> a store's view of a buyer, phone lookups, evidence, staff screens.</p>
    </article>
  </div>
  <p class="qfoot sr">One command is written to start the whole stack from production images, non-root (validated, not built yet): <span class="mono">docker compose --profile full up -d --build</span></p>
  <button type="button" class="backlink mono" data-go="qa"><svg class="li"><use href="#i-back"/></svg>All questions</button>
  <aside class="notes">Three engineering answers. Scale: a generator builds a world fifty times the demo data in its own database, with sixty thousand orders, twenty thousand claims and fifty thousand posts and comments. EXPLAIN on twenty-five routes found sixteen sequential scans of big tables; after migration 0064 and batched reads, four are left. Search went from seven hundred ninety-five to one hundred forty-one milliseconds at the ninety-fifth percentile, and a store's deadlines from three hundred seventy-four to twenty-four. Second, a CI workflow is set up for every push and pull request: ruff, the backend unit tests, the integration tests against real PostgreSQL, Redis and SeaweedFS containers, the website and app checks, the website build and its page budget, and the end-to-end suite every night. With APP_ENV set to prod, the API refuses to start with demo settings. Third, the phone app at the door: payment is cash on delivery, and the signal is often weak. The app keeps the last copy of the buyer's own orders, the stores' public facts, her checks and her disputes, and shows it only when the network has dropped, with the date of the copy and every action off. It is deleted at sign-out and on an account switch, and it never keeps a store's view of a buyer, whose every display must stay logged.</aside>
</section>
`);
