Deck.slide({
  id: "q7",
  title: "Q7 · Scalability and deployment",
  part: "Appendix",
  time: 0,
  notes: `The demo runs on one laptop, but the design scales. The API keeps no session state, so several API processes can run behind a load balancer. The arq workers scale on their own, and each job id is made of the outbox row id and its run number, so a job never runs twice. The outbox keeps jobs safe when Redis or a worker stops. Files go straight to storage, lists use cursor pagination, and a test fails when a demo route exceeds its budget of SQL statements; the same probes ran at fifty times the demo data. One compose command is written to start the whole stack from production images, with the API in two processes and nothing as root; the file was validated, but the images have not been built. With APP_ENV set to prod, the API refuses to start with demo settings and names each problem. A deployment would add managed PostgreSQL with pgvector, S3 storage and Redis.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>Q7</b>Appendix · Operations</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>Scalability and deployment: stateless API, a worker pool, an outbox, and a written but unbuilt production start.</h2>
    <dl class="kv wide fill" style="justify-content:center" data-build="1">
      <div><dt>Stateless API</dt><dd>Token authentication: more API processes behind a load balancer.</dd></div>
      <div><dt>Worker pool</dt><dd>arq workers scale on their own; a job id = the outbox row id + its run number, so a retry never runs twice.</dd></div>
      <div><dt>The outbox</dt><dd>A job is never lost when Redis or a worker stops; a failing job is retried up to five runs.</dd></div>
      <div><dt>Light requests</dt><dd>Presigned uploads, cursor pagination, a SQL-statement budget per demo route, tested at 50× the demo data; at the size of the demonstration every probed route answers in 127 ms or less at p95.</dd></div>
      <div><dt>Production start</dt><dd><b>docker compose --profile full up</b> is written: migrations, the API in two processes, the worker, the website, none as root; validated with <b>docker compose config</b>, <b>images never built</b>. With APP_ENV=prod the API refuses demo settings and names each problem (12 tests).</dd></div>
      <div><dt>Then</dt><dd>Managed PostgreSQL with pgvector, S3 storage, Redis; a request id in every answer and a health panel for the staff.</dd></div>
    </dl>
    <footer class="foot"><span class="cite">[18] Transactional outbox · [35] arq · [36] Docker · Report, §2.5, Fig. 2.6–2.7</span><span class="back" data-go="qa">All questions</span></footer>
  `,
});
