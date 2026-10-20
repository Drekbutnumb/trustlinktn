Deck.slide({
  id: "q10",
  class: "s-q",
  title: "Q10 · Why this stack",
  part: "Appendix",
  time: 0,
  notes: `Each choice answers a constraint. FastAPI validates every request and publishes the OpenAPI description from which both clients generate their typed client. PostgreSQL with pgvector gives one database for transactions, triggers and photo similarity. Redis and arq are a light job queue. SeaweedFS gives the S3 API after MinIO images stopped being published. Next.js and Expo share words and tokens. The CPU models work without any key. And a modular monolith keeps one transaction for rules that touch several areas, on one laptop.`,
  html: String.raw`
    <header class="mast"><span><b class="n">Q10</b>Appendix · Technology</span><span class="brand">TrustLink<b>TN</b></span></header>
    <h2 class="head">Why <em>this stack</em>?</h2>
    <button type="button" class="back" data-go="qa">All questions</button>
    <table class="tbl sm" data-build="1">
      <tbody>
        <tr><th>FastAPI + Pydantic</th><td>Validated requests and an OpenAPI description from which both clients generate a typed client.</td></tr>
        <tr><th>PostgreSQL 18 + pgvector</th><td>One database: transactions across areas, triggers that keep entries immutable, similar photos by HNSW.</td></tr>
        <tr><th>Redis + arq</th><td>An async job queue, rate limits and AI budgets, light on a 2 GB memory cap.</td></tr>
        <tr><th>SeaweedFS (S3 API)</th><td>Presigned uploads through the S3 API; MinIO images stopped being published.</td></tr>
        <tr><th>Next.js 16 + React 19</th><td>The website, in three languages, against the typed client.</td></tr>
        <tr><th>Expo SDK 57</th><td>The Android app, sharing words, tokens and helpers with the website.</td></tr>
        <tr><th>scikit-learn · RapidOCR · OpenCV</th><td>Models, OCR and face detection on the CPU, with no key.</td></tr>
        <tr><th>Modular monolith</th><td>One transaction for rules that touch several areas; it runs on one laptop.</td></tr>
      </tbody>
    </table>
    <p class="src"><span>Source: report, Chapter 2 · Architecture study (Table 2.4), Technologies</span><span>Each choice answers a constraint</span></p>
  `,
});
