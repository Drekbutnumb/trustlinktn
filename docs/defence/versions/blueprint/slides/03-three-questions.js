Deck.slide({
  id: "questions",
  class: "s-questions",
  title: "Three technical questions",
  part: "Problem",
  time: 55,
  notes: `So the problem is one question: how can each side get a reliable record of the other, built from the evidence people already hold, open to an answer, and without judging anyone?

It raises three technical questions. First, read: evidence is written in Derja, Arabizi and French, and we must read it without letting an AI decide. Second, score: five reports, three of them from linked accounts, must count as three groups, so coordinated reports cannot push a score up. Third, protect: phone numbers must be matched without being readable, so they are stored as a keyed hash and an encrypted copy.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">03</span>Problem statement</p>
    <h2 class="question">How can each side get a <em>reliable record</em> of the other, built from the evidence people already hold, open to an answer, and without judging anyone?</h2>
    <p class="spec" data-build="1">Three technical questions</p>
    <div class="cols-3 stretch fill">
      <article class="card qc" data-build="1">
        <header><span class="q">Q1</span><span>Read</span></header>
        <figure class="bp"><svg viewBox="0 0 440 190" width="440" height="190" role="img" aria-label="Arabizi normalization: flouss and flws become flous, 9bal becomes qbal.">
          <defs><marker id="q1-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="ah" d="M0 0L10 5L0 10z"/></marker></defs>
          <g data-build="2"><rect class="box" x="2" y="14" width="108" height="40"/><text x="56" y="42" text-anchor="middle">flouss</text><rect class="box" x="2" y="76" width="108" height="40"/><text x="56" y="104" text-anchor="middle">flws</text><rect class="box" x="2" y="138" width="108" height="40"/><text x="56" y="166" text-anchor="middle">9bal</text></g>
          <g data-build="3"><path class="wire draw" pathLength="1" d="M110 34 H190"/><path class="wire draw" pathLength="1" d="M110 96 H190"/><path class="wire draw" pathLength="1" d="M110 158 H190"/><rect class="box red" x="192" y="12" width="26" height="168" rx="13"/><path class="wire draw" pathLength="1" d="M218 34 C260 34 270 72 312 72" marker-end="url(#q1-ah)"/><path class="wire draw" pathLength="1" d="M218 96 C260 96 270 72 312 72" marker-end="url(#q1-ah)"/><path class="wire draw" pathLength="1" d="M218 158 H312" marker-end="url(#q1-ah)"/></g>
          <g data-build="4"><rect class="box" x="318" y="52" width="118" height="40"/><text class="fg" x="377" y="80" text-anchor="middle">flous</text><rect class="box" x="318" y="138" width="118" height="40"/><text class="fg" x="377" y="166" text-anchor="middle">qbal</text></g>
        </svg></figure>
        <p>Read evidence written in Derja, Arabizi and French, <strong>without letting an AI decide.</strong></p>
      </article>
      <article class="card qc" data-build="1">
        <header><span class="q">Q2</span><span>Score</span></header>
        <figure class="bp"><svg viewBox="0 0 440 190" width="440" height="190" role="img" aria-label="Five reports, three of them from linked accounts, count as three independent groups.">
          <defs><marker id="q2-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="ah" d="M0 0L10 5L0 10z"/></marker></defs>
          <g data-build="2"><rect class="hull" x="14" y="52" width="36" height="98" rx="18"/><circle class="dot" cx="32" cy="28" r="8"/><circle class="dot red" cx="32" cy="70" r="8"/><circle class="dot red" cx="32" cy="100" r="8"/><circle class="dot red" cx="32" cy="130" r="8"/><circle class="dot" cx="32" cy="172" r="8"/><text class="s" x="60" y="106">linked</text></g>
          <g data-build="3"><path class="wire draw" pathLength="1" d="M44 28 C120 28 130 40 190 40"/><path class="wire draw" pathLength="1" d="M44 70 C120 70 130 96 190 96"/><path class="wire draw" pathLength="1" d="M44 100 H190"/><path class="wire draw" pathLength="1" d="M44 130 C120 130 130 96 190 96"/><path class="wire draw" pathLength="1" d="M44 172 C120 172 130 152 190 152"/><rect class="box red" x="192" y="12" width="26" height="168" rx="13"/><path class="wire draw" pathLength="1" d="M218 40 H312" marker-end="url(#q2-ah)"/><path class="wire draw" pathLength="1" d="M218 96 H312" marker-end="url(#q2-ah)"/><path class="wire draw" pathLength="1" d="M218 152 H312" marker-end="url(#q2-ah)"/></g>
          <g data-build="4"><rect class="box" x="318" y="20" width="118" height="40"/><text class="fg" x="377" y="48" text-anchor="middle">group A</text><rect class="box" x="318" y="76" width="118" height="40"/><text class="fg" x="377" y="104" text-anchor="middle">group B</text><rect class="box" x="318" y="132" width="118" height="40"/><text class="fg" x="377" y="160" text-anchor="middle">group C</text></g>
        </svg></figure>
        <p>A score that coordinated reports from linked accounts <strong>cannot push up.</strong></p>
      </article>
      <article class="card qc" data-build="1">
        <header><span class="q">Q3</span><span>Protect</span></header>
        <figure class="bp"><svg viewBox="0 0 440 190" width="440" height="190" role="img" aria-label="A phone number is normalized, then stored as a keyed hash for matching, an encrypted copy and a masked hint.">
          <defs><marker id="q3-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="ah" d="M0 0L10 5L0 10z"/></marker></defs>
          <g data-build="2"><rect class="box" x="2" y="76" width="166" height="40"/><text x="85" y="104" text-anchor="middle">+216 ••••••••</text></g>
          <g data-build="3"><path class="wire draw" pathLength="1" d="M168 96 H190"/><rect class="box red" x="192" y="12" width="26" height="168" rx="13"/><path class="wire draw" pathLength="1" d="M218 96 C250 96 256 40 290 40" marker-end="url(#q3-ah)"/><path class="wire draw" pathLength="1" d="M218 96 H290" marker-end="url(#q3-ah)"/><path class="wire draw" pathLength="1" d="M218 96 C250 96 256 152 290 152" marker-end="url(#q3-ah)"/></g>
          <g data-build="4"><rect class="box" x="296" y="20" width="140" height="40"/><text class="fg" x="366" y="48" text-anchor="middle">hmac 9f2c…</text><rect class="box" x="296" y="76" width="140" height="40"/><text class="fg" x="366" y="104" text-anchor="middle">aes k2:Qx…</text><rect class="box" x="296" y="132" width="140" height="40"/><text class="fg" x="366" y="160" text-anchor="middle">hint ••456</text></g>
        </svg></figure>
        <p>Phone numbers that can be matched <strong>without being readable.</strong></p>
      </article>
    </div>
  `,
});
