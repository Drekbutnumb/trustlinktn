document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-arch" data-label="Architecture" data-part="3" data-time="55">
  <style>
    .s-arch .ag rect{fill:var(--well);stroke:var(--hair2);stroke-width:1.5;transition:stroke .5s var(--ease),fill .5s var(--ease)}
    .s-arch .ag svg{fill:none;stroke:var(--text);stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;transition:stroke .5s var(--ease)}
    .s-arch[data-at="4"] .ag.opt rect,.s-arch.full .ag.opt rect{stroke:var(--red);fill:var(--red-soft)}
    .s-arch[data-at="4"] .ag.opt svg,.s-arch.full .ag.opt svg{stroke:var(--red-text)}
    .s-arch[data-at="4"] .ab.ext.optbox rect,.s-arch.full .ab.ext.optbox rect{stroke:var(--red)}
    .s-arch .aw:not(.now) .acap.red{fill:var(--faint)}
    .s-arch .acap.tx{transition:fill .4s var(--ease)}
    .s-arch[data-at="1"] .acap.tx{fill:var(--red-text)}
    .s-arch[data-at="1"] .ab.chipbox:not(.ob) rect{stroke:var(--red)}
    .s-arch .ab.chipbox rect{transition:stroke .4s var(--ease)}
    .s-arch .jobs rect{transition:stroke .3s var(--ease),fill .3s var(--ease)}
    .s-arch .jobs rect:nth-of-type(1){--k:0}
    .s-arch .jobs rect:nth-of-type(2){--k:1}
    .s-arch .jobs rect:nth-of-type(3){--k:2}
    .s-arch .jobs rect:nth-of-type(4){--k:3}
    .s-arch .jobs rect:nth-of-type(5){--k:4}
    .s-arch.current[data-at="2"] .jobs rect{animation:s-arch-job 3.2s var(--ease) infinite;animation-delay:calc(var(--k) * .45s)}
    @keyframes s-arch-job{0%,20%,100%{stroke:var(--hair2);fill:var(--well)}8%{stroke:var(--red);fill:var(--red-soft)}}
    .s-arch .ab.sw rect{transition:stroke .5s var(--ease)}
    .s-arch[data-at="3"] .ab.sw>rect{stroke:var(--red)}
    @media (prefers-reduced-motion:reduce){.s-arch.current[data-at="2"] .jobs rect{animation:none}}
    .s-arch .acaps{top:626px;width:310px;height:300px}
    .s-arch .acaps p{font-size:24px;line-height:1.38;color:var(--soft)}
    .s-arch .acaps .mono{font-size:24px;margin-bottom:10px}
    .s-arch .acaps .b{transition:opacity .15s linear,transform .15s linear}
    .s-arch .acaps .b.on{transition:opacity .5s var(--ease) .18s,transform .8s var(--ease) .18s}
  </style>
  <p class="eyebrow mono sr"><span class="idx">19</span>Architecture</p>
  <h2 class="sr">An API-first modular monolith with a worker.</h2>
  <svg class="arch sr" viewBox="0 0 1680 700" role="img" aria-label="Architecture: the website and the Android app call one FastAPI API with thin routes, services and models; the API writes data and an outbox row in PostgreSQL in one transaction; a dispatcher moves jobs to Redis and the arq worker runs them with the same services and the external services; files go straight to SeaweedFS with presigned uploads.">
    <g class="ab"><rect x="0" y="20" width="310" height="110" rx="18"/><text class="at" x="24" y="64">Website</text><text class="as" x="24" y="100">Next.js 16 · React 19</text></g><g class="ag"><rect x="252" y="36" width="40" height="40" rx="11"/><svg x="260" y="44" width="24" height="24"><use href="#i-screen"/></svg></g>
    <g class="ab"><rect x="0" y="160" width="310" height="110" rx="18"/><text class="at" x="24" y="204">Android app</text><text class="as" x="24" y="240">Expo SDK 57</text></g><g class="ag"><rect x="252" y="176" width="40" height="40" rx="11"/><svg x="260" y="184" width="24" height="24"><use href="#i-phone"/></svg></g>
    <text class="acap" x="0" y="308">Typed client, OpenAPI</text>
    <g class="ab api"><rect x="370" y="0" width="540" height="420" rx="22"/><text class="at" x="396" y="44">FastAPI · /api/v1</text><text class="as" x="396" y="78">542 operations on 473 paths</text></g><g class="ag"><rect x="852" y="16" width="40" height="40" rx="11"/><svg x="860" y="24" width="24" height="24"><use href="#i-server"/></svg></g>
    <g class="ab in"><rect x="396" y="96" width="488" height="76" rx="14"/><text class="at s" x="420" y="128">Thin routes</text><text class="as" x="420" y="158">validate, call one service</text></g>
    <g class="ab in svc"><rect x="396" y="186" width="488" height="114" rx="14"/><text class="at s" x="420" y="218">Services</text><text class="as" x="420" y="250">every rule lives here</text><text class="as" x="420" y="280">one gate per store action</text></g>
    <g class="ab in"><rect x="396" y="314" width="488" height="82" rx="14"/><text class="at s" x="420" y="346">Models</text><text class="as" x="420" y="378">SQLAlchemy 2 · asyncpg</text></g>
    <g class="ab"><rect x="990" y="0" width="360" height="230" rx="18"/><text class="at" x="1014" y="44">PostgreSQL 18</text><text class="as" x="1014" y="78">+ pgvector, the source of truth</text></g><g class="ag"><rect x="1292" y="16" width="40" height="40" rx="11"/><svg x="1300" y="24" width="24" height="24"><use href="#i-grid"/></svg></g>
    <g class="ab chipbox"><rect x="1014" y="102" width="138" height="46" rx="10"/><text class="as c" x="1083" y="133" text-anchor="middle">data</text></g>
    <g class="ab chipbox ob"><rect x="1172" y="102" width="154" height="46" rx="10"/><text class="as c" x="1249" y="133" text-anchor="middle">outbox</text></g>
    <path class="brk" d="M1014 160 V168 H1326 V160 M1170 168 V178"/>
    <text class="acap tx" x="1170" y="208" text-anchor="middle">one transaction</text>
    <g class="ab"><rect x="990" y="266" width="360" height="118" rx="18"/><text class="at" x="1014" y="306">Redis</text><text class="as" x="1014" y="340">job queue · rate limits</text><text class="as" x="1014" y="368">AI budgets</text></g><g class="ag"><rect x="1292" y="282" width="40" height="40" rx="11"/><svg x="1300" y="290" width="24" height="24"><use href="#i-clock"/></svg></g>
    <g class="ab sw"><rect x="990" y="420" width="360" height="100" rx="18"/><text class="at" x="1014" y="460">SeaweedFS · S3</text><text class="as" x="1014" y="494">evidence files</text></g><g class="ag"><rect x="1292" y="436" width="40" height="40" rx="11"/><svg x="1300" y="444" width="24" height="24"><use href="#i-photo"/></svg></g>
    <g class="ab wk"><rect x="370" y="450" width="540" height="170" rx="22"/><text class="at" x="396" y="492">arq worker</text><text class="as" x="396" y="524">dispatcher every 3 s · same services</text><g class="ag"><rect x="852" y="466" width="40" height="40" rx="11"/><svg x="860" y="474" width="24" height="24"><use href="#i-cpu"/></svg></g>
      <g class="jobs"><rect x="396" y="546" width="112" height="44" rx="10"/><text x="452" y="576" text-anchor="middle">evidence</text><rect x="518" y="546" width="124" height="44" rx="10"/><text x="580" y="576" text-anchor="middle">ownership</text><rect x="652" y="546" width="90" height="44" rx="10"/><text x="697" y="576" text-anchor="middle">scores</text><rect x="752" y="546" width="82" height="44" rx="10"/><text x="793" y="576" text-anchor="middle">notify</text><rect x="844" y="546" width="40" height="44" rx="10"/><text x="864" y="576" text-anchor="middle">AI</text></g>
    </g>
    <g class="ab ext optbox"><rect x="1420" y="0" width="260" height="124" rx="18"/><text class="at s" x="1442" y="40">AI providers</text><text class="as" x="1442" y="72">Gemini → Groq</text><text class="as" x="1442" y="100">→ OpenRouter</text></g><g class="ag opt"><rect x="1626" y="14" width="40" height="40" rx="11"/><svg x="1634" y="22" width="24" height="24"><use href="#i-spark"/></svg></g>
    <g class="ab ext"><rect x="1420" y="154" width="260" height="124" rx="18"/><text class="at s" x="1442" y="194">Messaging</text><text class="as" x="1442" y="226">SMS · WhatsApp</text><text class="as" x="1442" y="254">e-mail</text></g><g class="ag"><rect x="1626" y="168" width="40" height="40" rx="11"/><svg x="1634" y="176" width="24" height="24"><use href="#i-chat"/></svg></g>
    <g class="ab ext"><rect x="1420" y="308" width="260" height="124" rx="18"/><text class="at s" x="1442" y="348">Social pages</text><text class="as" x="1442" y="380">headless browser</text><text class="as" x="1442" y="408">public pages</text></g><g class="ag"><rect x="1626" y="322" width="40" height="40" rx="11"/><svg x="1634" y="330" width="24" height="24"><use href="#i-globe"/></svg></g>
    <text class="acap" x="1420" y="470">Behind interfaces,</text>
    <text class="acap" x="1420" y="500">with fallbacks</text>
    <g class="ghost">
      <path d="M310 75 C350 75 350 134 396 134"/><path d="M310 215 C350 215 350 134 396 134"/><path d="M640 172 V186"/><path d="M640 300 V314"/>
      <path d="M884 243 C950 243 950 125 1014 125"/><path d="M1152 125 H1172"/><path d="M1326 125 C1392 125 1392 325 1350 325"/><path d="M990 325 C950 325 950 535 910 535"/>
      <path d="M910 600 H1381 Q1395 600 1395 586 V230 Q1395 216 1409 216 H1420"/>
      <path d="M640 450 V396"/>
      <path d="M310 240 H316 Q330 240 330 254 V632 Q330 646 344 646 H926 Q940 646 940 632 V484 Q940 470 954 470 H990"/>
    </g>
    <g class="aw b" data-step="1">
      <path class="awl" pathLength="1" d="M310 75 C350 75 350 134 396 134"/><path class="awl" pathLength="1" d="M640 172 V186"/><path class="awl" pathLength="1" d="M884 243 C950 243 950 125 1014 125"/><path class="awl" pathLength="1" d="M1152 125 H1172"/>
      <circle class="pk" style="offset-path:path('M310 75 C350 75 350 134 396 134 L640 134 L640 243 L884 243 C950 256 950 125 1014 125')"/>
      <circle class="pk" style="offset-path:path('M310 75 C350 75 350 134 396 134 L640 134 L640 243 L884 243 C950 256 950 125 1014 125 L1172 125');--pd:.5s"/>
    </g>
    <g class="aw b" data-step="2">
      <path class="awl" pathLength="1" d="M1326 125 C1392 125 1392 325 1350 325"/><path class="awl" pathLength="1" d="M990 325 C950 325 950 535 910 535"/><path class="awl" pathLength="1" d="M910 600 H1381 Q1395 600 1395 586 V230 Q1395 216 1409 216 H1420"/><path class="awl dash" pathLength="1" d="M640 450 V396"/>
      <circle class="pk" style="offset-path:path('M1326 125 C1392 125 1392 325 1350 325');--pd:0s"/>
      <circle class="pk" style="offset-path:path('M990 325 C950 325 950 535 910 535');--pd:.9s"/>
      <circle class="pk" style="offset-path:path('M910 600 H1381 Q1395 600 1395 586 V230 Q1395 216 1409 216 H1420');--pd:1.8s"/>
    </g>
    <g class="aw b" data-step="3">
      <path class="awl" pathLength="1" d="M310 240 H316 Q330 240 330 254 V632 Q330 646 344 646 H926 Q940 646 940 632 V484 Q940 470 954 470 H990"/>
      <circle class="pk" style="offset-path:path('M310 240 H316 Q330 240 330 254 V632 Q330 646 344 646 H926 Q940 646 940 632 V484 Q940 470 954 470 H990')"/>
      <text class="acap red" x="370" y="682">Presigned upload: files never pass through the API</text>
    </g>
  </svg>   <div class="acaps">
    <p class="b" data-only="1"><span class="mono">01 · A request</span>Data and its outbox row in one transaction. The API answers at commit.</p>
    <p class="b" data-only="2"><span class="mono">02 · A job</span>Every 3 s the dispatcher moves rows to Redis; the worker runs them.</p>
    <p class="b" data-only="3"><span class="mono">03 · A file</span>Bytes go straight to storage; the server checks type, size, SHA-256.</p>
    <p class="b" data-only="4"><span class="mono">04 · Modules</span>Communities and AI can be switched off: a client sees 404.</p>
  </div>
  <aside class="notes">The architecture is an API-first modular monolith with a background worker. Two clients, the Next.js website and the Expo app, call one FastAPI API with five hundred forty-two operations on four hundred seventy-three paths. Routes are thin; every rule lives in the services. Follow a request: it writes its data and, in the same transaction, an outbox row, so no background job is ever lost. Every three seconds the dispatcher moves pending rows to Redis, and the arq worker runs them with the same services: evidence, ownership checks, scores, notifications, AI. Files never pass through the API: clients upload them straight to storage with presigned URLs.</aside>
</section>
`);
