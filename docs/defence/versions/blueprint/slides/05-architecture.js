Deck.slide({
  id: "architecture",
  class: "s-arch",
  title: "System architecture",
  part: "Architecture",
  time: 90,
  notes: `The architecture is an API-first modular monolith with a background worker. Two clients, the Next.js website and the Expo Android app, call one FastAPI API with five hundred forty-two operations on four hundred seventy-three paths, through a typed client generated from its OpenAPI description. Routes are thin: they validate and call one service. Every rule lives in the services, and one gate guards every store action.

PostgreSQL 18 with pgvector is the single source of truth. Redis holds the job queue, the rate limits, the AI budgets and the worker's heartbeat. SeaweedFS stores the evidence files through the S3 API.

The arq worker runs the slow work with the same service code: evidence, ownership checks, scores, notifications, AI. External services sit behind one interface each, with a fallback, so none is required for the demo.

Follow the red path: a request writes its data and, in the same transaction, an outbox row. Every three seconds the dispatcher moves pending rows to Redis, and the worker runs them. And files never pass through the API: the client uploads them straight to storage with a presigned URL.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">05</span>Architecture</p>
    <h2>An API-first modular monolith with a worker.</h2>
    <figure class="bp fill">
      <svg viewBox="0 0 1696 700" preserveAspectRatio="xMidYMin meet" role="img" aria-label="Architecture: the website and the Android app call one FastAPI API with thin routes, services and models; the API writes data and an outbox row in PostgreSQL in one transaction; a dispatcher moves jobs to Redis and the arq worker runs them with the same services and the external services; files go straight to SeaweedFS with presigned uploads.">
        <defs>
          <marker id="ar-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="ah" d="M0 0L10 5L0 10z"/></marker>
          <marker id="ar-ahr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path class="ahr" d="M0 0L10 5L0 10z"/></marker>
        </defs>
        <g data-build="1">
          <rect class="box" x="0" y="20" width="320" height="100"/><text class="t" x="24" y="62">Website</text><text class="s" x="24" y="94">Next.js 16 · React 19</text>
          <rect class="box" x="0" y="150" width="320" height="100"/><text class="t" x="24" y="192">Android app</text><text class="s" x="24" y="224">Expo SDK 57</text>
          <text class="lab" x="0" y="292">typed client, generated</text><text class="lab" x="0" y="318">from the OpenAPI description</text>
        </g>
        <g data-build="2">
          <path class="wire draw" pathLength="1" d="M320 70 C350 70 350 138 400 138" marker-end="url(#ar-ah)"/>
          <path class="wire draw" pathLength="1" d="M320 200 C350 200 350 138 400 138"/>
          <rect class="box deep" x="380" y="0" width="560" height="430"/>
          <text class="t big" x="404" y="46">FastAPI · /api/v1</text><text class="s" x="404" y="78">542 operations on 473 paths · Pydantic</text>
          <rect class="box" x="404" y="100" width="512" height="76"/><text class="t" x="428" y="132">Thin routes</text><text class="s" x="428" y="160">validate the input, call one service</text>
          <rect class="box red" x="404" y="192" width="512" height="114"/><text class="t" x="428" y="224">Services</text><text class="s" x="428" y="254">every rule lives here</text><text class="s" x="428" y="284">one gate per store action</text>
          <rect class="box" x="404" y="322" width="512" height="82"/><text class="t" x="428" y="354">Models</text><text class="s" x="428" y="384">SQLAlchemy 2 · asyncpg</text>
          <path class="wire draw" pathLength="1" d="M660 176 V192"/><path class="wire draw" pathLength="1" d="M660 306 V322"/>
        </g>
        <g data-build="3">
          <path class="wire draw" pathLength="1" d="M916 363 C970 363 960 125 1010 125" marker-end="url(#ar-ah)"/>
          <rect class="box" x="1010" y="0" width="370" height="230"/><text class="t" x="1034" y="44">PostgreSQL 18</text><text class="s" x="1034" y="78">+ pgvector · source of truth</text>
          <rect class="box deep" x="1034" y="102" width="138" height="46"/><text x="1103" y="133" text-anchor="middle">data</text>
          <rect class="box red" x="1192" y="102" width="164" height="46"/><text class="red" x="1274" y="133" text-anchor="middle">outbox</text>
          <path class="dimline" d="M1034 160 V168 H1356 V160 M1195 168 V178"/><text class="lab" x="1195" y="206" text-anchor="middle">one transaction</text>
          <rect class="box" x="1010" y="266" width="370" height="118"/><text class="t" x="1034" y="306">Redis</text><text class="s" x="1034" y="338">job queue · rate limits</text><text class="s" x="1034" y="366">AI budgets · heartbeat</text>
          <rect class="box" x="1010" y="420" width="370" height="100"/><text class="t" x="1034" y="460">SeaweedFS · S3 API</text><text class="s" x="1034" y="494">evidence files · presigned</text>
          <text class="lab" x="1010" y="552">presigned upload: files never</text><text class="lab" x="1010" y="578">pass through the API</text>
          <path class="wire draw" pathLength="1" d="M1356 125 C1410 125 1410 325 1380 325" marker-end="url(#ar-ah)"/>
        </g>
        <g data-build="4">
          <path class="wire draw" pathLength="1" d="M1010 325 C960 325 960 565 940 565" marker-end="url(#ar-ah)"/>
          <path class="wire dash" d="M660 470 V404"/>
          <rect class="box deep" x="380" y="470" width="560" height="190"/><text class="t big" x="404" y="512">arq worker</text><text class="s" x="404" y="544">dispatcher every 3 s · the same services</text>
          <rect class="box" x="404" y="566" width="104" height="44"/><text class="s" x="456" y="595" text-anchor="middle">evidence</text>
          <rect class="box" x="518" y="566" width="118" height="44"/><text class="s" x="577" y="595" text-anchor="middle">ownership</text>
          <rect class="box" x="646" y="566" width="82" height="44"/><text class="s" x="687" y="595" text-anchor="middle">scores</text>
          <rect class="box" x="738" y="566" width="78" height="44"/><text class="s" x="777" y="595" text-anchor="middle">notify</text>
          <rect class="box" x="826" y="566" width="44" height="44"/><text class="s" x="848" y="595" text-anchor="middle">AI</text>
          <text class="s" x="404" y="642">+ scheduled jobs: closings, nightly scores</text>
        </g>
        <g data-build="5">
          <path class="wire draw" pathLength="1" d="M940 620 H1410 Q1425 620 1425 605 V90 Q1425 75 1440 75" marker-end="url(#ar-ah)"/>
          <path class="wire draw" pathLength="1" d="M320 230 H326 Q340 230 340 244 V672 Q340 686 354 686 H966 Q980 686 980 672 V484 Q980 470 994 470 H1010" marker-end="url(#ar-ah)"/>
          <rect class="box dim" x="1440" y="0" width="256" height="150"/><text class="t" x="1462" y="40">AI providers</text><text class="s" x="1462" y="72">Gemini → Groq</text><text class="s" x="1462" y="100">→ OpenRouter</text><text class="s" x="1462" y="128">only with a key</text>
          <rect class="box dim" x="1440" y="176" width="256" height="124"/><text class="t" x="1462" y="216">Local models</text><text class="s" x="1462" y="248">scikit-learn</text><text class="s" x="1462" y="276">RapidOCR · OpenCV</text>
          <rect class="box dim" x="1440" y="326" width="256" height="124"/><text class="t" x="1462" y="366">Messaging</text><text class="s" x="1462" y="398">SMS · WhatsApp</text><text class="s" x="1462" y="426">e-mail</text>
          <rect class="box dim" x="1440" y="476" width="256" height="124"/><text class="t" x="1462" y="516">Social pages</text><text class="s" x="1462" y="548">headless Chromium</text><text class="s" x="1462" y="576">public pages only</text>
          <text class="lab" x="1440" y="636">behind interfaces,</text><text class="lab" x="1440" y="662">with fallbacks</text>
        </g>
        <g data-build="6">
          <path class="wire live draw" pathLength="1" d="M320 70 C350 70 350 138 400 138"/>
          <path class="wire live draw" pathLength="1" d="M660 176 V192 M660 306 V322"/>
          <path class="wire live draw" pathLength="1" d="M916 363 C970 363 960 125 1010 125"/>
          <path class="wire live draw" pathLength="1" d="M1356 125 C1410 125 1410 325 1380 325"/>
          <path class="wire live draw" pathLength="1" d="M1010 325 C960 325 960 565 940 565"/>
          <circle class="pk" style="offset-path:path('M320 70 C350 70 350 138 400 138 L660 138 L660 363 L916 363 C970 363 960 125 1010 125 L1356 125 C1410 125 1410 325 1380 325 L1010 325 C960 325 960 565 940 565');--run:7s"/>
          <circle class="pk" style="offset-path:path('M320 70 C350 70 350 138 400 138 L660 138 L660 363 L916 363 C970 363 960 125 1010 125 L1356 125 C1410 125 1410 325 1380 325 L1010 325 C960 325 960 565 940 565');--run:7s;--pd:3.5s"/>
        </g>
      </svg>
    </figure>
    <p class="legend" data-build="6"><span><i></i>the live path: one request, then its background job</span><span><i class="ink"></i>other data flows</span><span>modules off by config (communities, AI) answer 404 and the clients hide them</span></p>
  `,
});
