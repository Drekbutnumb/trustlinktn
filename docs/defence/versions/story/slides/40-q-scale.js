Deck.slide({
  id: "q7",
  class: "s-q",
  title: "Q7 · Scalability and deployment",
  part: "Appendix · Questions",
  time: 0,
  notes: `The demo runs on one laptop, but the design scales. The API keeps no session state, so several API processes can run behind a load balancer. The arq workers scale on their own, and each job id is made of the outbox row id and its run number. The outbox keeps jobs safe when Redis or a worker stops. Files go straight to storage, lists use cursor pagination, and a test fails when a demo route exceeds its budget of SQL statements.

The same probes ran on a world fifty times the demo data, in its own database: sixty thousand orders, twenty thousand claims, fifty thousand posts and comments. EXPLAIN on twenty-five routes found sixteen sequential scans of big tables; after migration 0064 and batched reads, four are left. Search went from seven hundred ninety-five to one hundred forty-one milliseconds at the ninety-fifth percentile.

One compose command is written to start the whole stack from production images, with the API as a non-root user; the file is validated, but the images have not been built yet. A deployment would add managed PostgreSQL with pgvector, S3 storage and Redis.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Q7</span>Appendix · operations</p>
    <h2>Scalability and deployment?</h2>
    <div class="ops">
      <article class="card flat">
        <p class="k">The design scales</p>
        <ul class="list">
          <li><b>Stateless API</b> with token auth: more processes behind a load balancer.</li>
          <li><b>arq workers</b> scale on their own; job ids are idempotent.</li>
          <li><b>The outbox:</b> a job is never lost when Redis or a worker stops.</li>
          <li><b>Light requests:</b> presigned uploads, cursor pagination, a SQL budget per demo route.</li>
          <li><b>A plan:</b> production images defined (compose profile "full", validated, not built yet); then managed PostgreSQL with pgvector, S3 storage, Redis.</li>
        </ul>
      </article>
      <article class="card flat">
        <p class="k">50× the demo data, in its own database</p>
        <p>60,000 orders, 20,000 claims, 50,000 posts, 50,000 comments. EXPLAIN on 25 routes: 16 sequential scans of big tables, 4 after the fixes (migration 0064).</p>
        <table class="otab">
          <thead><tr><th scope="col">p95, 21 runs</th><th scope="col">Before</th><th scope="col">After</th></tr></thead>
          <tbody>
            <tr><th scope="row">Search</th><td class="before">795 ms</td><td>141 ms</td></tr>
            <tr><th scope="row">A store's deadlines</th><td class="before">374 ms</td><td>24 ms</td></tr>
            <tr><th scope="row">A store's "À vous"</th><td class="before">96 ms</td><td>34 ms</td></tr>
            <tr><th scope="row">Public store page</th><td class="before">115 ms</td><td>80 ms</td></tr>
          </tbody>
        </table>
      </article>
    </div>
    <button type="button" class="back" data-go="qa">All questions</button>
  `,
});
