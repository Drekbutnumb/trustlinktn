(() => {
  const F = window.Fig;
  const block = (x, y, w, h, t, subs, cls) => `${F.rect(x, y, w, h, `box${cls ? " " + cls : ""}`, { rx: 14 })}${F.text(x + 24, y + 42, t, "disp")}${(subs || []).map((s, i) => F.text(x + 24, y + 74 + i * 26, s, "tick")).join("")}`;
  const inner = (x, y, w, h, t, s, s2) => `${F.rect(x, y, w, h, "box", { rx: 10 })}${F.text(x + 22, y + 34, t, "lab b")}${s ? F.text(x + 22, y + 62, s, "tick") : ""}${s2 ? F.text(x + 22, y + 88, s2, "tick") : ""}`;
  const chip = (x, y, w, t, cls) => `${F.rect(x, y, w, 40, `box${cls ? " " + cls : ""}`, { rx: 8 })}${F.text(x + w / 2, y + 27, t, "tick", { "text-anchor": "middle" })}`;
  const svg = `
    ${block(0, 40, 300, 100, "Website", ["Next.js 16 · React 19"])}
    ${block(0, 170, 300, 100, "Android app", ["Expo SDK 57"])}
    ${F.text(0, 310, "typed client from", "tick")}
    ${F.text(0, 338, "the OpenAPI description", "tick")}
    ${F.rect(370, 0, 540, 400, "box", { rx: 16 })}
    ${F.text(396, 44, "FastAPI · /api/v1", "disp")}
    ${F.text(396, 76, "542 operations on 473 paths", "tick")}
    ${inner(396, 100, 488, 72, "Thin routes", "validate, call one service")}
    ${inner(396, 188, 488, 100, "Services", "every rule lives here", "one gate per store action")}
    ${inner(396, 304, 488, 72, "Models", "SQLAlchemy 2 · asyncpg")}
    ${block(990, 0, 360, 220, "PostgreSQL 18", ["+ pgvector", "the source of truth"])}
    ${chip(1014, 120, 140, "data")}
    ${chip(1170, 120, 156, "outbox", "red")}
    ${F.text(1014, 196, "one transaction", "k")}
    ${block(990, 260, 360, 120, "Redis", ["job queue · rate limits", "AI budgets"])}
    ${block(990, 420, 360, 120, "SeaweedFS · S3 API", ["evidence files,", "presigned uploads"])}
    ${F.rect(370, 436, 540, 140, "box", { rx: 14 })}
    ${F.text(394, 478, "arq worker", "disp")}
    ${F.text(394, 510, "dispatcher every 3 s · the same services", "tick")}
    ${chip(396, 524, 110, "evidence")}${chip(516, 524, 122, "ownership")}${chip(648, 524, 92, "scores")}${chip(750, 524, 84, "notify")}${chip(844, 524, 44, "AI")}
    ${block(1380, 0, 316, 130, "AI providers", ["Gemini → Groq →", "OpenRouter"])}
    ${block(1380, 150, 316, 100, "Messaging", ["SMS · WhatsApp · e-mail"])}
    ${block(1380, 270, 316, 100, "Social pages", ["a headless browser"])}
    ${F.text(1380, 412, "behind one interface", "tick")}
    ${F.text(1380, 438, "each, with a fallback:", "tick")}
    ${F.text(1380, 464, "the demo needs none", "tick")}
    <g data-build="1">
      ${F.text(0, 24, "01 · a request", "k red")}
      <path class="wire red draw" pathLength="1" d="M300 90 C 336 90, 336 136, 370 136"/>
      ${F.arrow(910, 140, 990, 140, "red")}
      ${F.circle(1030, 140, 7, "dot red")}
      ${F.circle(1186, 140, 7, "dot red")}
    </g>
    <g data-build="2">
      ${F.arrow(1248, 160, 1248, 260, "")}
      <path class="wire draw" pathLength="1" d="M990 320 C 950 320, 950 480, 920 480"/>
      ${F.arrow(930, 480, 912, 480, "")}
      ${F.text(1236, 246, "02 · a job", "k", { "text-anchor": "end" })}
    </g>
    <g data-build="3">
      <path class="wire draw" pathLength="1" d="M300 220 C 340 220, 320 416, 352 416 H 940 C 962 416, 962 480, 978 480"/>
      ${F.arrow(972, 480, 990, 480, "")}
      ${F.text(0, 398, "03 · a file never", "k")}
      ${F.text(0, 426, "passes through", "k")}
      ${F.text(0, 454, "the API", "k")}
    </g>`;

  Deck.slide({
    id: "architecture",
    class: "s-arch",
    title: "Architecture",
    part: "How it was built",
    time: 50,
    notes: `The architecture is an API-first modular monolith with a background worker. Two clients, the Next.js website and the Expo app, call one FastAPI API with five hundred forty-two operations on four hundred seventy-three paths. Routes are thin; every rule lives in the services.

Follow a request: it writes its data and, in the same transaction, an outbox row, so no background job is ever lost. Every three seconds the dispatcher moves pending rows to Redis, and the arq worker runs them with the same services: evidence, ownership checks, scores, notifications, AI. A job waits in the table if Redis stops.

Files never pass through the API: clients upload them straight to storage with presigned URLs, and the server checks the type, the size and the SHA-256. External services sit behind one interface each, with a fallback, so none of them is required for the demonstration.`,
    html: String.raw`
      <header class="mast"><span><b class="n">20</b>Architecture</span><span class="brand">TrustLink<b>TN</b></span></header>
      <h2 class="head">An API-first modular monolith <em>with a worker</em>.</h2>
      <div class="fig fill fit">
        <svg viewBox="0 0 1696 580" role="img" aria-label="Architecture: the website and the Android app call one FastAPI API with thin routes, services and models; the API writes data and an outbox row in PostgreSQL in one transaction; a dispatcher moves jobs to Redis and the arq worker runs them with the same services; files go straight to SeaweedFS with presigned uploads; AI providers, messaging and social pages sit behind interfaces with fallbacks.">
          ${svg}
        </svg>
      </div>
      <div class="legend">
        <p data-build="1"><b>01 · A request</b>Data and its outbox row are written in one transaction. The API answers at commit.</p>
        <p data-build="2"><b>02 · A job</b>Pending rows move to Redis and the worker runs them. A job waits in the table if Redis stops.</p>
        <p data-build="3"><b>03 · A file</b>The client sends the bytes straight to storage; the server checks type, size and SHA-256.</p>
      </div>
      <p class="src"><span>Source: report, Figure 2.6 · Deployment diagram; Chapter 2 · Chosen architecture</span><span>140 tables · 36 lookup tables · 63 migrations</span></p>
    `,
  });
})();
