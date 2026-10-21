document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-q" id="q7" data-label="Scalability and deployment" data-part="5" data-time="0" data-appendix>
  <style>
    #q7 .qlist.narrow{width:790px;margin-top:30px}
    #q7 .qlist.narrow li{grid-template-columns:56px 1fr;gap:20px;align-items:start;padding:15px 0;font-size:24px;line-height:1.34;transition:opacity .6s var(--ease),transform 1s var(--ease)}
    #q7 .qlist.narrow li .ico{width:56px;height:56px;border-radius:15px}
    #q7 .qlist.narrow li .ico svg{width:30px;height:30px}
    #q7 .qlist.narrow li p{font-size:24px;line-height:1.34;color:var(--soft)}
    #q7 .qlist.narrow li .mono{display:block;font-size:22px;margin-bottom:3px;color:var(--red-text)}
  </style>
  <p class="eyebrow mono sr"><span class="idx">Q7</span>Appendix · Operations</p>
  <h2 class="sr" data-vt="q7">Scalability and deployment?</h2>
  <ul class="qlist narrow ui">
    <li class="b" data-step="1"><span class="ico"><svg><use href="#i-server"/></svg></span><p><span class="mono">Stateless API</span>Token auth: more API processes behind a load balancer.</p></li>
    <li class="b" data-step="2"><span class="ico"><svg><use href="#i-cpu"/></svg></span><p><span class="mono">Worker pool</span>arq workers scale on their own; job ids are idempotent.</p></li>
    <li class="b" data-step="3"><span class="ico"><svg><use href="#i-lock"/></svg></span><p><span class="mono">The outbox</span>A job is never lost when Redis or a worker stops.</p></li>
    <li class="b" data-step="4"><span class="ico"><svg><use href="#i-photo"/></svg></span><p><span class="mono">Light requests</span>Presigned uploads, cursor pagination, SQL budgets tested, also at 50× the demo data.</p></li>
    <li class="b" data-step="5"><span class="ico"><svg><use href="#i-out"/></svg></span><p><span class="mono">A plan</span>Production images are defined (compose profile “full”, validated, not built yet); then managed PostgreSQL with pgvector, S3 storage, Redis.</p></li>
  </ul>
  <figure class="umlcard sr"><img src="../report/uml/out/c2-deployment.png" alt="Deployment diagram of TrustLinkTN for the live demonstration: Windows host with the API, worker and web app, WSL with PostgreSQL, Redis and SeaweedFS, and the external services."><figcaption class="mono">Deployment diagram · report, Chapter 2</figcaption></figure>
  <button type="button" class="backlink mono" data-go="qa"><svg class="li"><use href="#i-back"/></svg>All questions</button>
  <aside class="notes">The demo runs on one laptop, but the design scales. The API keeps no session state, so several API processes can run behind a load balancer. The arq workers scale on their own, and each job id is made of the outbox row id and its run number. The outbox keeps jobs safe when Redis or a worker stops. Files go straight to storage, lists use cursor pagination, and a test fails when a demo route exceeds its budget of SQL statements; the same probes ran on a world fifty times the demo data. One compose command is written to start the whole stack from production images, with the API running as a non-root user; the file is validated, but the images have not been built yet. A deployment would add managed PostgreSQL with pgvector, S3 storage and Redis.</aside>
</section>
`);
