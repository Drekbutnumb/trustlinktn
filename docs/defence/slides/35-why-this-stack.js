document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-q" id="q10" data-label="Why this stack" data-part="5" data-time="0" data-appendix>
  <style>
    #q10 .stack2{table-layout:fixed;margin-top:28px}
    #q10 .stack2 tr{transition:opacity .6s var(--ease)}
    #q10 .stack2 tr.b{transform:none;transition:opacity .6s var(--ease),transform 1s var(--ease)}
    #q10 .stack2 tr.b:not(.on){opacity:0}
    #q10 .stack2 th{width:600px;padding:10px 24px 10px 0;vertical-align:middle;font-family:var(--fm);font-weight:500;font-size:25px;letter-spacing:0;white-space:nowrap}
    #q10 .stack2 th .in{display:flex;align-items:center;gap:20px}
    #q10 .stack2 th .ico{width:50px;height:50px;border-radius:14px}
    #q10 .stack2 th .ico svg{width:27px;height:27px}
    #q10 .stack2 td{padding:10px 0;vertical-align:middle;font-size:25px;line-height:1.3;color:var(--muted)}
    #q10 .stack2 tr.now th{color:var(--red-text)}
  </style>
  <p class="eyebrow mono sr"><span class="idx">Q10</span>Appendix · Technology</p>
  <h2 class="sr" data-vt="q10">Why this stack?</h2>
  <table class="stack2 ui">
    <colgroup><col style="width:600px"><col></colgroup>
    <tbody>
      <tr class="b" data-step="1"><th><span class="in"><span class="ico"><svg><use href="#i-doc"/></svg></span>FastAPI + Pydantic</span></th><td>Validated requests and an OpenAPI description from which both clients generate a typed client.</td></tr>
      <tr class="b" data-step="1"><th><span class="in"><span class="ico"><svg><use href="#i-server"/></svg></span>PostgreSQL 18 + pgvector</span></th><td>One database: transactions across areas, triggers that keep entries immutable, and similar photos by HNSW.</td></tr>
      <tr class="b" data-step="2"><th><span class="in"><span class="ico"><svg><use href="#i-clock"/></svg></span>Redis + arq</span></th><td>An async job queue, rate limits and AI budgets, light on a 2 GB memory cap.</td></tr>
      <tr class="b" data-step="2"><th><span class="in"><span class="ico"><svg><use href="#i-photo"/></svg></span>SeaweedFS (S3 API)</span></th><td>Presigned uploads through the S3 API; MinIO images stopped being published.</td></tr>
      <tr class="b" data-step="3"><th><span class="in"><span class="ico"><svg><use href="#i-globe"/></svg></span>Next.js 16 + React 19</span></th><td>The website, in three languages, against the typed client.</td></tr>
      <tr class="b" data-step="3"><th><span class="in"><span class="ico"><svg><use href="#i-phone"/></svg></span>Expo SDK 57</span></th><td>The Android app, sharing words, tokens and helpers with the website.</td></tr>
      <tr class="b" data-step="4"><th><span class="in"><span class="ico"><svg><use href="#i-cpu"/></svg></span>scikit-learn · RapidOCR · OpenCV</span></th><td>Models, OCR and face detection on the CPU, with no key.</td></tr>
      <tr class="b" data-step="4"><th><span class="in"><span class="ico"><svg><use href="#i-grid"/></svg></span>Modular monolith</span></th><td>One transaction for rules that touch several areas; it runs on one laptop.</td></tr>
    </tbody>
  </table>
  <button type="button" class="backlink mono" data-go="qa"><svg class="li"><use href="#i-back"/></svg>All questions</button>
  <aside class="notes">Each choice answers a constraint. FastAPI validates every request and publishes the OpenAPI description from which both clients generate their client. PostgreSQL with pgvector gives one database for transactions, triggers and photo similarity. Redis and arq are a light job queue. SeaweedFS gives the S3 API after MinIO images stopped being published. Next.js and Expo share words and tokens. The CPU models work without any key. And a modular monolith keeps one transaction for rules that touch several areas, on one laptop.</aside>
</section>
`);
