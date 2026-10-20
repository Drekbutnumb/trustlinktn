Deck.slide({
  id: "architecture",
  class: "s-arch",
  title: "The architecture in one picture",
  part: "Epilogue · Behind the story",
  time: 55,
  notes: `The architecture in one picture: an API-first modular monolith with a background worker.

Two clients, the Next.js website and the Expo app, call one FastAPI API, five hundred forty-two operations on four hundred seventy-three paths, through a typed client generated from the OpenAPI description. Routes are thin; every rule lives in the services; one gate guards every store action.

Follow a request: it writes its data and, in the same transaction, an outbox row, so no background job is ever lost. Every three seconds the dispatcher moves pending rows to Redis, and the arq worker runs them with the same services: evidence processing, ownership checks, scores, notifications, AI. If Redis or a worker stops, the job waits in the table.

Files never pass through the API: a client uploads them straight to SeaweedFS with a presigned URL, and the server checks the type, the size and the SHA-256. External services, the AI providers, SMS and WhatsApp, the social pages read by a headless browser, sit behind interfaces with fallbacks. Communities and the AI can be switched off: a client sees 404 and hides them.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Epilogue</span>Architecture</p>
    <h2>An API-first modular monolith with a worker.</h2>
    <figure class="chart arch fill">
      <svg viewBox="0 0 1696 660" role="img" aria-label="Architecture: the website and the Android app call one FastAPI API with thin routes, services and models; the API writes data and an outbox row in PostgreSQL in one transaction; a dispatcher moves jobs to Redis and the arq worker runs them with the same services and the external services; files go straight to SeaweedFS with presigned uploads.">
        <g class="ab"><rect x="0" y="20" width="300" height="100" rx="16"/><text class="at" x="22" y="62">Website</text><text class="as" x="22" y="96">Next.js 16 · React 19</text></g>
        <g class="ab"><rect x="0" y="160" width="300" height="100" rx="16"/><text class="at" x="22" y="202">Android app</text><text class="as" x="22" y="236">Expo SDK 57</text></g>
        <text class="ac" x="0" y="300">TYPED CLIENT · OPENAPI</text>
        <g class="ab api"><rect x="380" y="0" width="540" height="420" rx="20"/><text class="at" x="404" y="44">FastAPI · /api/v1</text><text class="as" x="404" y="78">542 operations on 473 paths</text></g>
        <g class="ab in"><rect x="404" y="98" width="492" height="76" rx="12"/><text class="at s" x="426" y="130">Thin routes</text><text class="as" x="426" y="160">validate, call one service</text></g>
        <g class="ab in svc"><rect x="404" y="188" width="492" height="112" rx="12"/><text class="at s" x="426" y="220">Services</text><text class="as" x="426" y="252">every rule lives here</text><text class="as" x="426" y="282">one gate per store action</text></g>
        <g class="ab in"><rect x="404" y="314" width="492" height="84" rx="12"/><text class="at s" x="426" y="346">Models</text><text class="as" x="426" y="378">SQLAlchemy 2 · asyncpg</text></g>
        <g class="ab"><rect x="1000" y="0" width="360" height="230" rx="16"/><text class="at" x="1022" y="44">PostgreSQL 18</text><text class="as" x="1022" y="78">+ pgvector · the source of truth</text></g>
        <g class="ab chipbox"><rect x="1022" y="102" width="140" height="46" rx="10"/><text class="as" x="1092" y="133" text-anchor="middle">data</text></g>
        <g class="ab chipbox ob"><rect x="1180" y="102" width="156" height="46" rx="10"/><text class="as" x="1258" y="133" text-anchor="middle">outbox</text></g>
        <path class="brk" d="M1022 160 V168 H1336 V160 M1179 168 V178"/>
        <text class="ac" x="1179" y="208" text-anchor="middle">ONE TRANSACTION</text>
        <g class="ab"><rect x="1000" y="266" width="360" height="118" rx="16"/><text class="at" x="1022" y="306">Redis</text><text class="as" x="1022" y="340">job queue · rate limits</text><text class="as" x="1022" y="368">AI budgets</text></g>
        <g class="ab"><rect x="1000" y="420" width="360" height="100" rx="16"/><text class="at" x="1022" y="460">SeaweedFS · S3</text><text class="as" x="1022" y="494">evidence files</text></g>
        <g class="ab"><rect x="380" y="450" width="540" height="170" rx="20"/><text class="at" x="404" y="492">arq worker</text><text class="as" x="404" y="524">dispatcher every 3 s · the same services</text>
          <g class="jobs"><rect x="404" y="548" width="112" height="44" rx="10"/><text x="460" y="577" text-anchor="middle">evidence</text><rect x="526" y="548" width="126" height="44" rx="10"/><text x="589" y="577" text-anchor="middle">ownership</text><rect x="662" y="548" width="92" height="44" rx="10"/><text x="708" y="577" text-anchor="middle">scores</text><rect x="764" y="548" width="84" height="44" rx="10"/><text x="806" y="577" text-anchor="middle">notify</text><rect x="858" y="548" width="40" height="44" rx="10"/><text x="878" y="577" text-anchor="middle">AI</text></g>
        </g>
        <g class="ab ext"><rect x="1430" y="0" width="266" height="124" rx="16"/><text class="at s" x="1452" y="40">AI providers</text><text class="as" x="1452" y="72">Gemini → Groq</text><text class="as" x="1452" y="100">→ OpenRouter</text></g>
        <g class="ab ext"><rect x="1430" y="154" width="266" height="124" rx="16"/><text class="at s" x="1452" y="194">Messaging</text><text class="as" x="1452" y="226">SMS · WhatsApp</text><text class="as" x="1452" y="254">e-mail</text></g>
        <g class="ab ext"><rect x="1430" y="308" width="266" height="124" rx="16"/><text class="at s" x="1452" y="348">Social pages</text><text class="as" x="1452" y="380">headless browser</text><text class="as" x="1452" y="408">public pages only</text></g>
        <text class="ac" x="1430" y="470">BEHIND INTERFACES,</text>
        <text class="ac" x="1430" y="498">WITH FALLBACKS</text>
        <g data-build="1">
          <path class="wire" d="M300 70 C350 70 350 136 390 136"/><polygon class="arrow" points="390,129 404,136 390,143"/>
          <path class="wire" d="M300 210 C350 210 350 136 390 136"/>
          <path class="wire" d="M896 244 C950 244 950 125 990 125"/><polygon class="arrow" points="990,118 1004,125 990,132"/>
          <path class="wire" d="M1162 125 H1172"/>
        </g>
        <g data-build="2">
          <path class="wire red" d="M1336 125 C1400 125 1400 325 1372 325"/><polygon class="arrow red" points="1372,318 1360,325 1372,332"/>
          <path class="wire red" d="M1000 325 C950 325 950 535 932 535"/><polygon class="arrow red" points="932,528 920,535 932,542"/>
          <path class="wire" d="M920 600 H1395 Q1409 600 1409 586 V230 Q1409 216 1423 216 H1424"/><polygon class="arrow" points="1416,209 1430,216 1416,223"/>
          <path class="wire dash" d="M650 450 V410"/>
        </g>
        <g data-build="3">
          <path class="wire" d="M300 240 H316 Q330 240 330 254 V632 Q330 646 344 646 H940 Q954 646 954 632 V484 Q954 470 968 470 H986"/><polygon class="arrow" points="986,463 1000,470 986,477"/>
          <text class="ac red" x="1696" y="640" text-anchor="end">PRESIGNED UPLOAD · FILES NEVER PASS THROUGH THE API</text>
        </g>
      </svg>
    </figure>
    <div class="caps">
      <p data-build="1"><span>01 · A request</span>Data and its outbox row are written in one transaction. The API answers at commit.</p>
      <p data-build="2"><span>02 · A job</span>The dispatcher moves pending rows to Redis; the worker runs them. A job waits in the table if Redis stops.</p>
      <p data-build="3"><span>03 · A file</span>The client sends the bytes straight to storage with a presigned URL; the server checks type, size and SHA-256.</p>
      <p data-build="3"><span>04 · Modules</span>Communities and the AI can be switched off. A client sees 404 and hides them.</p>
    </div>
  `,
});
