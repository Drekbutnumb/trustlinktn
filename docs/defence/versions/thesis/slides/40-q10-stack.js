Deck.slide({
  id: "q10",
  title: "Q10 · Why this stack",
  part: "Appendix",
  time: 0,
  notes: `Each choice answers a constraint. FastAPI validates every request with Pydantic and publishes the OpenAPI description from which both clients generate their typed client. PostgreSQL with pgvector gives one database for transactions, triggers and photo similarity, and pg_trgm serves the search of posts. Redis and arq are a light job queue under a two-gigabyte memory cap. SeaweedFS gives the S3 API after MinIO images stopped being published. Next.js and Expo share words, tokens and helpers. RapidOCR, OpenCV and scikit-learn work on the CPU without any key. And a modular monolith keeps one transaction for rules that touch several areas, on one laptop.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>Q10</b>Appendix · Technology</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>Each choice of the stack answers a constraint of the project.</h2>
    <div class="fill" style="display:flex;flex-direction:column;justify-content:center" data-build="1">
      <table class="table" style="font-size:23px">
        <tbody>
          <tr><th>FastAPI + Pydantic</th><td>Validated requests; an OpenAPI description from which both clients generate a typed client.</td></tr>
          <tr><th>PostgreSQL 18 + pgvector + pg_trgm</th><td>One database: transactions across areas, triggers that keep entries immutable, similar photos by HNSW, search of posts.</td></tr>
          <tr><th>Redis + arq</th><td>An async job queue, rate limits, AI budgets, request counters and the worker's heartbeat; light under a 2 GB memory cap.</td></tr>
          <tr><th>SeaweedFS (S3 API)</th><td>Presigned uploads through the S3 API; MinIO images stopped being published.</td></tr>
          <tr><th>Next.js 16 + React 19 + TypeScript</th><td>The website, in French, Arabic and English, against the typed client.</td></tr>
          <tr><th>Expo SDK 57 + React Native 0.86</th><td>The Android app, sharing words, tokens and helpers with the website through one sync script.</td></tr>
          <tr><th>RapidOCR · OpenCV · scikit-learn</th><td>OCR, face detection and the three internal models on the CPU, with no key.</td></tr>
          <tr><th>Modular monolith + worker</th><td>One transaction for rules that touch several areas; it runs on one laptop with the data services in WSL 2.</td></tr>
        </tbody>
      </table>
    </div>
    <footer class="foot"><span class="cite">[28] FastAPI · [31]–[33] PostgreSQL, pgvector, pg_trgm · [34] [35] Redis, arq · [38] SeaweedFS · [39] [41] Next.js, React · [45] [46] React Native, Expo · [51]–[53]</span><span class="back" data-go="qa">All questions</span></footer>
  `,
});
