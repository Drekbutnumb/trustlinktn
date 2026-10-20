Deck.slide({
  id: "architecture",
  title: "Architecture: an API-first modular monolith with a worker",
  part: "5 · Design",
  time: 50,
  notes: `Three architectural styles were compared: a layered monolith, microservices, and a modular monolith. The constraints decided. Many rules touch several areas in one step: approving a claim changes its state, opens the reply window, writes the audit log and schedules the notification, and all of these must succeed or fail together, which one database gives in one transaction. The whole system must run on one laptop where the data services share two gigabytes of memory, and one developer gains nothing from network boundaries.

So TrustLinkTN is an API-first modular monolith with a background worker. Two clients, the Next.js website and the Expo application, call one FastAPI API, five hundred forty-two operations on four hundred seventy-three paths, through a typed client generated from its OpenAPI description. Routes are thin; every rule lives in the services. A service that starts a background job writes an outbox row in the same transaction as its data; every three seconds the dispatcher moves pending rows to Redis, and the arq worker runs them with the same services. Files never pass through the API: clients upload them straight to storage with presigned URLs.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>§ 5</b>Requirements and global design</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>An API-first modular monolith with a background worker fed by a transactional outbox.</h2>
    <div class="cols-3-2 fill">
      <figure class="fig uml" data-build="1">
        <div class="img"><img src="../../../report/uml/out/c2-deployment.png" alt="Deployment diagram for the live demonstration: a web browser and an Android phone with the Expo application call the Next.js website and the FastAPI API on the Windows computer; the arq worker dispatches outbox rows; PostgreSQL 18 with pgvector, Redis and SeaweedFS run in WSL 2 under Docker Engine; the external services are the AI providers, the messaging gateway and the public store pages."></div>
        <figcaption><b>Fig. 4</b> · Deployment for the live demonstration: one Windows computer, three data services in WSL 2, external services behind interfaces. <span class="r">Report, Fig. 2.6</span></figcaption>
      </figure>
      <dl class="kv" data-build="2">
        <div><dt>Choice</dt><dd>One database, local transactions, module switches (<b>COMMUNITY_ENABLED</b>, <b>AI_ENABLED</b>); a client sees 404 and hides the module.</dd></div>
        <div><dt>API</dt><dd><b>542 operations on 473 paths</b> under /api/v1; thin routes validate and call one service; every rule lives in the services.</dd></div>
        <div><dt>Outbox</dt><dd>The data and its outbox row in <b>one transaction</b>; the dispatcher moves pending rows to Redis every 3 s; a job waits in the table when Redis or the worker stops.</dd></div>
        <div><dt>Files</dt><dd>Presigned uploads: the bytes go straight to SeaweedFS; the server checks type, size and SHA-256.</dd></div>
      </dl>
    </div>
    <footer class="foot"><span class="cite">[23] Lewis & Fowler, Microservices · [24] Fowler, MonolithFirst · [18] Richardson, Transactional outbox · [22] OpenAPI</span><span class="ref">Report, §2.5, Table 2.4</span></footer>
  `,
});
