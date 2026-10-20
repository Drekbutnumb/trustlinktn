Deck.slide({
  id: "q7",
  class: "s-q",
  title: "Q7 · Why this stack",
  part: "Appendix",
  time: 0,
  notes: `Each choice answers a constraint. FastAPI validates every request and publishes the OpenAPI description from which both clients generate a typed client. PostgreSQL with pgvector gives one database for transactions, triggers and photo similarity. Redis and arq are a light job queue.

SeaweedFS gives the S3 API, since MinIO images stopped being published. Next.js and Expo share words and tokens. The CPU models need no key. And a modular monolith keeps one transaction for rules that touch several areas, and runs on one laptop.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Q7</span>Appendix · Technology</p>
    <h2>Why this stack?</h2>
    <table class="table fill">
      <tbody>
        <tr><td class="k">FastAPI + Pydantic</td><td>Validated requests and an OpenAPI description from which both clients generate a typed client.</td></tr>
        <tr><td class="k">PostgreSQL 18 + pgvector</td><td>One database: transactions across areas, triggers that keep entries immutable, and similar photos by HNSW.</td></tr>
        <tr><td class="k">Redis + arq</td><td>An async job queue, rate limits and AI budgets, light on a 2 GB memory cap.</td></tr>
        <tr><td class="k">SeaweedFS (S3 API)</td><td>Presigned uploads through the S3 API; MinIO images stopped being published.</td></tr>
        <tr><td class="k">Next.js 16 + React 19</td><td>The website, in three languages, against the typed client.</td></tr>
        <tr><td class="k">Expo SDK 57</td><td>The Android app, sharing words, tokens and helpers with the website.</td></tr>
        <tr><td class="k">scikit-learn · RapidOCR · OpenCV</td><td>Models, OCR and face detection on the CPU, with no key.</td></tr>
        <tr><td class="k">Modular monolith</td><td>One transaction for rules that touch several areas; it runs on one laptop.</td></tr>
      </tbody>
    </table>
    <button type="button" class="backlink" data-go="qa">All questions</button>
  `,
});
