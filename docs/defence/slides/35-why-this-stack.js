document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-q" id="q10" data-label="Why this stack" data-part="5" data-time="0" data-appendix>
  <p class="eyebrow mono sr"><span class="idx">Q10</span>Appendix · Technology</p>
  <h2 class="sr" data-vt="q10">Why this stack?</h2>
  <table class="stack2 sr">
    <tbody>
      <tr><th>FastAPI + Pydantic</th><td>Validated requests and an OpenAPI description from which both clients generate a typed client.</td></tr>
      <tr><th>PostgreSQL 18 + pgvector</th><td>One database: transactions across areas, triggers that keep entries immutable, and similar photos by HNSW.</td></tr>
      <tr><th>Redis + arq</th><td>An async job queue, rate limits and AI budgets, light on a 2 GB memory cap.</td></tr>
      <tr><th>SeaweedFS (S3 API)</th><td>Presigned uploads through the S3 API; MinIO images stopped being published.</td></tr>
      <tr><th>Next.js 16 + React 19</th><td>The website, in three languages, against the typed client.</td></tr>
      <tr><th>Expo SDK 57</th><td>The Android app, sharing words, tokens and helpers with the website.</td></tr>
      <tr><th>scikit-learn · RapidOCR · OpenCV</th><td>Models, OCR and face detection on the CPU, with no key.</td></tr>
      <tr><th>Modular monolith</th><td>One transaction for rules that touch several areas; it runs on one laptop.</td></tr>
    </tbody>
  </table>
  <button type="button" class="backlink mono" data-go="qa"><svg class="li"><use href="#i-back"/></svg>All questions</button>
  <aside class="notes">Each choice answers a constraint. FastAPI validates every request and publishes the OpenAPI description from which both clients generate their client. PostgreSQL with pgvector gives one database for transactions, triggers and photo similarity. Redis and arq are a light job queue. SeaweedFS gives the S3 API after MinIO images stopped being published. Next.js and Expo share words and tokens. The CPU models work without any key. And a modular monolith keeps one transaction for rules that touch several areas, on one laptop.</aside>
</section>
`);
