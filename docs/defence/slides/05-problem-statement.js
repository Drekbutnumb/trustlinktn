document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-problem" data-label="Problem statement" data-part="0" data-time="50">
  <p class="eyebrow mono sr"><span class="idx">05</span>Problem statement</p>
  <h2 class="question sr">How can each side get a <em>reliable record</em> of the other, built from the evidence people already hold, open to an answer, and without judging anyone?</h2>
  <div class="rule sr"><span class="mono">Three technical questions</span><i></i></div>
  <div class="qs">
    <article class="qc panel b" data-step="1">
      <i class="scan" aria-hidden="true"></i>
      <header class="mono"><span class="q">Q1</span><span>Read</span></header>
      <svg class="mini" viewBox="0 24 420 176" role="img" aria-label="Arabizi normalization: flouss and flws become flous, 9bal becomes qbal">
        <path class="w" pathLength="1" style="--k:0" data-flow="1" data-dur="1.6" d="M96 52 H180"/>
        <path class="w" pathLength="1" style="--k:1" data-flow="1" data-dur="1.8" d="M96 112 H180"/>
        <path class="w" pathLength="1" style="--k:2" data-flow="1" data-dur="1.7" d="M96 172 H180"/>
        <path class="w" pathLength="1" style="--k:4" data-flow="1" data-dur="1.9" d="M202 52 C250 52 262 82 310 82"/>
        <path class="w" pathLength="1" style="--k:5" data-flow="1" data-dur="2.1" d="M202 112 C250 112 262 82 310 82"/>
        <path class="w" pathLength="1" style="--k:6" data-flow="1" data-dur="2" d="M202 172 H310"/>
        <g class="chip"><rect x="0" y="34" width="96" height="36" rx="18"/><text x="48" y="52">flouss</text></g>
        <g class="chip"><rect x="0" y="94" width="96" height="36" rx="18"/><text x="48" y="112">flws</text></g>
        <g class="chip"><rect x="0" y="154" width="96" height="36" rx="18"/><text x="48" y="172">9bal</text></g>
        <rect class="gate" x="180" y="30" width="22" height="164" rx="11"/><circle class="gate-core" cx="191" cy="112" r="4"/>
        <g class="chip out"><rect x="310" y="64" width="110" height="36" rx="18"/><text x="365" y="82">flous</text></g>
        <g class="chip out"><rect x="310" y="154" width="110" height="36" rx="18"/><text x="365" y="172">qbal</text></g>
      </svg>
      <p>Read evidence written in Derja, Arabizi and French, <strong>without letting an AI decide.</strong></p>
    </article>
    <article class="qc panel b" data-step="2">
      <i class="scan" aria-hidden="true"></i>
      <header class="mono"><span class="q">Q2</span><span>Score</span></header>
      <svg class="mini" viewBox="0 24 420 176" role="img" aria-label="Five reports, three of them from linked accounts, count as three independent groups">
        <rect class="hull" x="14" y="58" width="32" height="108" rx="16"/>
        <path class="w" pathLength="1" style="--k:0" data-flow="1" data-dur="1.8" d="M38 40 C110 40 120 52 180 52"/>
        <path class="w" pathLength="1" style="--k:1" data-flow="1" data-dur="1.9" d="M38 76 C110 76 120 112 180 112"/>
        <path class="w" pathLength="1" style="--k:2" data-flow="1" data-dur="1.7" d="M38 112 H180"/>
        <path class="w" pathLength="1" style="--k:3" data-flow="1" data-dur="2" d="M38 148 C110 148 120 112 180 112"/>
        <path class="w" pathLength="1" style="--k:4" data-flow="1" data-dur="1.8" d="M38 184 C110 184 120 172 180 172"/>
        <path class="w" pathLength="1" style="--k:5" data-flow="1" data-dur="1.6" d="M202 52 H310"/>
        <path class="w" pathLength="1" style="--k:6" data-flow="1" data-dur="1.6" d="M202 112 H310"/>
        <path class="w" pathLength="1" style="--k:7" data-flow="1" data-dur="1.6" d="M202 172 H310"/>
        <circle class="dot" cx="30" cy="40" r="8"/><circle class="dot linked" cx="30" cy="76" r="8"/><circle class="dot linked" cx="30" cy="112" r="8"/><circle class="dot linked" cx="30" cy="148" r="8"/><circle class="dot" cx="30" cy="184" r="8"/>
        <rect class="gate" x="180" y="30" width="22" height="164" rx="11"/><circle class="gate-core" cx="191" cy="112" r="4"/>
        <g class="chip out"><rect x="310" y="34" width="110" height="36" rx="18"/><text x="365" y="52">group A</text></g>
        <g class="chip out"><rect x="310" y="94" width="110" height="36" rx="18"/><text x="365" y="112">group B</text></g>
        <g class="chip out"><rect x="310" y="154" width="110" height="36" rx="18"/><text x="365" y="172">group C</text></g>
      </svg>
      <p>A score that coordinated reports from linked accounts <strong>cannot push up.</strong></p>
    </article>
    <article class="qc panel b" data-step="3">
      <i class="scan" aria-hidden="true"></i>
      <header class="mono"><span class="q">Q3</span><span>Protect</span></header>
      <svg class="mini" viewBox="0 24 420 176" role="img" aria-label="A phone number is normalized, then stored as a keyed hash for matching, an encrypted copy and a masked hint">
        <path class="w" pathLength="1" style="--k:0" data-flow="1" data-dur="1.2" d="M164 112 H180"/>
        <path class="w" pathLength="1" style="--k:4" data-flow="1" data-dur="1.8" d="M202 112 C240 112 250 52 284 52"/>
        <path class="w" pathLength="1" style="--k:5" data-flow="1" data-dur="1.5" d="M202 112 H284"/>
        <path class="w" pathLength="1" style="--k:6" data-flow="1" data-dur="1.8" d="M202 112 C240 112 250 172 284 172"/>
        <g class="chip"><rect x="0" y="94" width="164" height="36" rx="18"/><text x="82" y="112">+216 ••••••••</text></g>
        <rect class="gate" x="180" y="30" width="22" height="164" rx="11"/><circle class="gate-core" cx="191" cy="112" r="4"/>
        <g class="chip out"><rect x="284" y="34" width="136" height="36" rx="18"/><text x="352" y="52">hmac 9f2c…</text></g>
        <g class="chip out"><rect x="284" y="94" width="136" height="36" rx="18"/><text x="352" y="112">aes k2:Qx…</text></g>
        <g class="chip out"><rect x="284" y="154" width="136" height="36" rx="18"/><text x="352" y="172">hint ••456</text></g>
      </svg>
      <p>Phone numbers that can be matched <strong>without being readable.</strong></p>
    </article>
  </div>
  <aside class="notes">So the problem is one question: how can each side get a reliable record of the other, built from the evidence people already hold, open to an answer, and without judging anyone? It raises three technical questions. First, reading evidence written in Derja, Arabizi and French, without letting an AI decide. Second, a score that coordinated reports from linked accounts cannot push up: here five reports, three of them linked, count as three groups. Third, phone numbers that can be matched but not read: they are stored as a keyed hash and an encrypted copy.</aside>
</section>
`);
