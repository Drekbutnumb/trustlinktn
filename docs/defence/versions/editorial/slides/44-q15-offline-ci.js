Deck.slide({
  id: "q15",
  class: "s-q",
  title: "Q15 · CI, images and the phone without network",
  part: "Appendix",
  time: 0,
  notes: `Three engineering answers. A CI workflow is set up for every push and pull request: ruff and the backend unit tests, the integration tests against real PostgreSQL, Redis and SeaweedFS containers, the website and app checks, the website build and its page budget, and the end-to-end suite every night. On the twentieth of October it had not yet run on GitHub: the same checks ran on the development machine. With APP_ENV set to prod, the API refuses to start with demo settings and names each problem.

One compose command is written to start the whole stack from production images, none as root; the file is validated, the images were not built.

Third, the phone at the door: payment is cash on delivery, and the signal is often weak. The app keeps the last copy of the buyer's own orders, the stores' public facts, her checks and her disputes, and shows it only when the network has dropped, with the date of the copy and every action off. It is deleted at sign-out and on an account switch, and it never keeps a store's view of a buyer, whose every display must stay logged.`,
  html: String.raw`
    <header class="mast"><span><b class="n">Q15</b>Appendix · Engineering</span><span class="brand">TrustLink<b>TN</b></span></header>
    <h2 class="head">CI, production images and <em>a phone without network</em>?</h2>
    <button type="button" class="back" data-go="qa">All questions</button>
    <div class="qcards fill">
      <article data-build="1">
        <h3>A CI workflow for every push</h3>
        <p>ruff and the backend unit tests · integration tests on PostgreSQL 18 with pgvector, Redis and SeaweedFS · website: typecheck, lint, unit tests, build, page budget · phone app: typecheck, lint, unit tests · end to end every night.</p>
        <p style="margin-top:12px"><b>Not yet run on GitHub</b> on 20 October 2026: the same checks ran on the development machine.</p>
      </article>
      <article data-build="2">
        <h3>Production images</h3>
        <p>One command starts the whole stack from production images, none of them as root: migrations, the API in two processes, the worker, the website.</p>
        <p style="margin-top:12px"><b>Written and validated, never built.</b> With APP_ENV=prod, the API refuses to start on demo settings and names each problem (12 tests).</p>
      </article>
      <article data-build="3">
        <h3>The phone, at the door</h3>
        <p>Her orders, each store's public facts, her checks and Mes litiges, from the last copy, only when the network dropped: “Hors ligne · données du 19/10 à 14:02”, actions off.</p>
        <p style="margin-top:12px"><b>Never kept:</b> a store's view of a buyer, phone lookups, evidence, staff screens. Deleted at sign-out or an account switch.</p>
      </article>
    </div>
    <p class="src"><span>Source: report, Chapter 2 · CI, production images; Chapter 5 · Offline copy, failure states</span><span>docker compose --profile full up -d --build</span></p>
  `,
});
