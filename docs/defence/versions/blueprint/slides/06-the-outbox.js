Deck.slide({
  id: "outbox",
  class: "s-outbox",
  title: "The transactional outbox",
  part: "Architecture",
  time: 60,
  notes: `Why an outbox? A service that starts a background job writes a row in the outbox table in the same transaction as its data. When the transaction commits, the API answers, and the row is durable.

Every three seconds, the dispatcher of the worker takes the pending rows and places them in the Redis queue, with a job id made of the row id and its run number. The worker runs the job by calling the same services as the API. A failing job is retried, up to five runs.

If Redis or the worker is stopped, the row simply waits in the table: no job is ever lost, and nothing is sent twice. The worker also runs the scheduled jobs, such as the closing of unanswered claims every fifteen minutes and the nightly recomputation of the scores. It writes a heartbeat every three seconds; after thirty seconds of silence, the health endpoint reports it and the moderation overview shows the command that starts it.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">06</span>Architecture · reliability</p>
    <h2>A job is written with its data. It is never lost.</h2>
    <figure class="bp">
      <svg viewBox="0 0 1696 350" width="1696" height="350" role="img" aria-label="Sequence: the API inserts the data and the outbox row and commits; every three seconds the worker takes the pending rows, enqueues a job in Redis, runs it with the same services and marks it done or retried.">
        <defs><marker id="ob-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="ah" d="M0 0L10 5L0 10z"/></marker><marker id="ob-ahr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path class="ahr" d="M0 0L10 5L0 10z"/></marker></defs>
        <g data-build="1">
          <rect class="box" x="100" y="6" width="220" height="56"/><text class="t" x="210" y="42" text-anchor="middle">API</text>
          <rect class="box" x="540" y="6" width="220" height="56"/><text class="t" x="650" y="42" text-anchor="middle">PostgreSQL</text>
          <rect class="box" x="980" y="6" width="220" height="56"/><text class="t" x="1090" y="42" text-anchor="middle">Redis</text>
          <rect class="box" x="1420" y="6" width="220" height="56"/><text class="t" x="1530" y="42" text-anchor="middle">arq worker</text>
          <path class="ghost" d="M210 62 V340 M650 62 V340 M1090 62 V340 M1530 62 V340"/>
        </g>
        <g data-build="2">
          <path class="wire live draw" pathLength="1" d="M210 100 H646" marker-end="url(#ob-ahr)"/><text class="fg" x="222" y="90">1 · INSERT data + outbox row</text>
          <path class="wire live draw" pathLength="1" d="M210 146 H646" marker-end="url(#ob-ahr)"/><text class="fg" x="222" y="136">2 · COMMIT, then answer</text>
        </g>
        <g data-build="3">
          <path class="wire draw" pathLength="1" d="M1530 192 H654" marker-end="url(#ob-ah)"/><text x="1102" y="182">3 · every 3 s: take pending rows</text>
          <path class="wire draw" pathLength="1" d="M1530 238 H1094" marker-end="url(#ob-ah)"/><text x="1102" y="228">4 · enqueue · id = row id + run</text>
        </g>
        <g data-build="4">
          <path class="wire draw" pathLength="1" d="M1090 284 H1526" marker-end="url(#ob-ah)"/><text x="1102" y="274">5 · run with the same services</text>
          <path class="wire draw" pathLength="1" d="M1530 330 H654" marker-end="url(#ob-ah)"/><text x="1102" y="320">6 · done, or retried (≤ 5 runs)</text>
          <circle class="pk" style="offset-path:path('M210 100 H650 V192 H1530 V238 H1090 V284 H1530');--run:6s"/>
        </g>
      </svg>
    </figure>
    <div class="steps fill">
      <article class="card" data-build="5"><h4>Never lost</h4><p>The row and its data commit together. A crash before the commit leaves nothing; after it, the job exists.</p></article>
      <article class="card" data-build="5"><h4>If Redis or the worker stops</h4><p>The row waits in the table. The dispatcher picks it up when they are back.</p></article>
      <article class="card" data-build="6"><h4>Scheduled jobs too</h4><p>Unanswered claims are closed every 15 minutes; the scores are recomputed every night.</p></article>
      <article class="card" data-build="6"><h4>Heartbeat</h4><p>Every 3 s. After 30 s of silence, <span class="mono">GET /health</span> reports it and the moderation overview shows the start command.</p></article>
    </div>
  `,
});
