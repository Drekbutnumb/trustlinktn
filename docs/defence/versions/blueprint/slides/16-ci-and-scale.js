Deck.slide({
  id: "scale",
  class: "s-ci",
  title: "CI and the 50× scale test",
  part: "Quality",
  time: 80,
  notes: `Two engineering checks before any launch. First, continuous integration: a GitHub Actions workflow is set to run on every push and pull request: ruff and the backend unit tests, the integration tests against the PostgreSQL with pgvector, Redis and SeaweedFS images of the demo, the website checks, its production build and its page weight budget, the phone app checks, and the end-to-end suite every night. Honesty: on the twentieth of October the workflow had not yet run on GitHub; the same checks ran on the development machine.

Second, scale. A generator copies the demo world fifty times into its own database: fifteen hundred users, seven hundred stores, sixty thousand orders, twenty thousand claims, fifty thousand posts and fifty thousand comments, in ten to thirteen seconds. The query budget test then calls twenty-five routes twenty-one times each and runs EXPLAIN ANALYZE: it found sixteen sequential scans over tables of more than five thousand rows; four remain, costing eight to twenty-two milliseconds. Migration 0064 added the indexes these scans called for, and two per-item patterns became batched queries. Search went from seven hundred ninety-five to one hundred forty-one milliseconds at the ninety-fifth percentile, and a store's deadlines from three hundred seventy-four to twenty-four.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">16</span>Quality · operations</p>
    <h2>A CI workflow for every push. A world 50× the demo.</h2>
    <div class="cols-2-3 fill">
      <div class="ci stack sm">
        <article class="card" data-build="1"><p class="spec"><b>01</b> · lint and unit</p><p>ruff · the backend unit tests</p></article>
        <article class="card" data-build="1"><p class="spec"><b>02</b> · integration</p><p>Service containers: pgvector/pgvector:pg18, redis:8, SeaweedFS</p></article>
        <article class="card" data-build="2"><p class="spec"><b>03</b> · website and app</p><p>pnpm check (typecheck, lint, unit) · production build · page budget: ≤ 1.3 MiB first-load JS per route</p></article>
        <article class="card" data-build="2"><p class="spec"><b>04</b> · nightly</p><p>The end-to-end suite; the report is kept when it fails</p></article>
        <p class="honest" data-build="3">Not yet run on GitHub on 20 Oct 2026: the same checks ran on the development machine</p>
      </div>
      <article class="card" data-build="4">
        <p class="spec"><b>50 ×</b> · app.demo.scale, in its own database</p>
        <p class="small soft">1,500 users · 700 stores · 60,000 orders · 20,000 claims · 50,000 posts · 50,000 comments, generated in 10 to 13 s. 25 routes × 21 runs under <span class="mono">EXPLAIN ANALYZE</span>: 16 sequential scans over tables of more than 5,000 rows, 4 left after migration 0064 and batched reads, costing 8 to 22 ms.</p>
        <table class="table" data-build="5">
          <thead><tr><th>p95 at 50×</th><th class="num">Before</th><th class="num">After</th><th>What changed</th></tr></thead>
          <tbody>
            <tr><td>Search, all results</td><td class="num">795 ms</td><td class="num">141 ms</td><td>trigram and full-text GIN indexes on posts</td></tr>
            <tr><td>A store's deadlines</td><td class="num">374 ms</td><td class="num">24 ms</td><td>78 statements → 12, batched</td></tr>
            <tr><td>“À vous”, store owner</td><td class="num">96 ms</td><td class="num">34 ms</td><td>91 statements → 25, batched</td></tr>
            <tr><td>Public store page, signed out</td><td class="num">115 ms</td><td class="num">80 ms</td><td>indexes of migration 0064</td></tr>
            <tr><td>Community feed of one subject</td><td class="num">390 ms</td><td class="num">365 ms</td><td>—</td></tr>
          </tbody>
        </table>
        <p class="note" data-build="5">At the demo's size, every probed route answers in <b>127 ms or less</b> at the 95th percentile.</p>
      </article>
    </div>
  `,
});
