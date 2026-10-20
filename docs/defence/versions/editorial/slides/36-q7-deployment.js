Deck.slide({
  id: "q7",
  class: "s-q",
  title: "Q7 · Scalability and deployment",
  part: "Appendix",
  time: 0,
  notes: `The demo runs on one laptop, but the design scales. The API keeps no session state, so several API processes can run behind a load balancer. The arq workers scale on their own, and each job id is made of the outbox row id and its run number. The outbox keeps jobs safe when Redis or a worker stops. Files go straight to storage, lists use cursor pagination, and a test fails when a demo route exceeds its budget of SQL statements; the same probes ran on a world fifty times the demo data.

One compose command is written to start the whole stack from production images, with the API as a non-root user; the file is validated with docker compose config, but the images have not been built yet. A deployment would add managed PostgreSQL with pgvector, S3 storage and Redis.`,
  html: String.raw`
    <header class="mast"><span><b class="n">Q7</b>Appendix · Operations</span><span class="brand">TrustLink<b>TN</b></span></header>
    <h2 class="head">Scalability and <em>deployment</em>?</h2>
    <button type="button" class="back" data-go="qa">All questions</button>
    <div class="g fill">
      <ul class="qlist c6" style="--k:1">
        <li data-build="1"><span class="k">Stateless API</span><span>Token auth: more API processes behind a load balancer.</span></li>
        <li data-build="1"><span class="k">Worker pool</span><span>arq workers scale on their own; job ids are idempotent (row id + run number).</span></li>
        <li data-build="2"><span class="k">The outbox</span><span>A job is never lost when Redis or a worker stops.</span></li>
        <li data-build="2"><span class="k">Light requests</span><span>Presigned uploads, cursor pagination, SQL budgets tested, also at 50× the demo data.</span></li>
        <li data-build="3"><span class="k">A plan</span><span>Production images are defined (compose profile “full”, validated, not built yet); then managed PostgreSQL with pgvector, S3 storage, Redis.</span></li>
      </ul>
      <figure class="figure white contain c6" data-build="1">
        <img src="../../../report/uml/out/c2-deployment.png" alt="Deployment diagram for the live demonstration: a web browser and an Android phone call the Next.js website and the FastAPI API; the website, the API and the arq worker run on the Windows computer; PostgreSQL 18 with pgvector, Redis and SeaweedFS run in WSL 2 with Docker Engine; external services are AI providers, a messaging gateway and public store pages.">
        <figcaption>Deployment diagram · report, Figure 2.6</figcaption>
      </figure>
    </div>
    <p class="src"><span>Source: report, Chapter 2 · Chosen architecture; Delivery, scale and observability</span><span>docker compose --profile full up: written and validated, images never built</span></p>
  `,
});
