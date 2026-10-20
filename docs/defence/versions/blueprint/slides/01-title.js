Deck.slide({
  id: "title",
  class: "s-title",
  title: "Title sheet",
  part: "Opening",
  time: 40,
  notes: `Good morning. My name is Ghazi Slema. I present TrustLinkTN, my final-year project for the Bachelor's degree in Business Information Systems at Esprit School of Business, carried out at [Company] with my supervisors [Name] and [Name].

This talk is the engineering blueprint of the platform: how it is built, how a claim travels through it, which rules the code guarantees, and how it was tested. The drawing on the right is the whole system in five tiers; we will open each one.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">01</span>Final-year project defence · Engineering blueprint</p>
    <div class="t-wrap cols-3-2 fill">
      <div class="stack">
        <h1 class="brand" data-build="1">TrustLink<b>TN</b></h1>
        <p class="tagline" data-build="2">Evidence-backed reporting for Tunisian online commerce.<br><span>The technical deep-dive.</span></p>
        <p class="lead" data-build="3">A buyer checks a store before paying. A store checks a buyer before shipping. Claims carry evidence, get a right of reply and are shown as facts.</p>
      </div>
      <figure class="bp center" data-build="2">
        <svg viewBox="0 0 640 470" width="640" height="470" role="img" aria-label="The five tiers of the system: presentation, application, processing, data and external services.">
          <g data-build="3"><rect class="box" x="20" y="20" width="520" height="66"/><text class="lab" x="40" y="47">01 · Presentation</text><text class="s" x="40" y="73">Next.js website · Expo Android app</text></g>
          <g data-build="3"><rect class="box" x="20" y="104" width="520" height="66"/><text class="lab" x="40" y="131">02 · Application</text><text class="s" x="40" y="157">FastAPI · /api/v1 · 542 operations</text></g>
          <g data-build="3"><rect class="box" x="20" y="188" width="520" height="66"/><text class="lab" x="40" y="215">03 · Processing</text><text class="s" x="40" y="241">arq worker fed by a transactional outbox</text></g>
          <g data-build="3"><rect class="box" x="20" y="272" width="520" height="66"/><text class="lab" x="40" y="299">04 · Data</text><text class="s" x="40" y="325">PostgreSQL 18 + pgvector · Redis · S3</text></g>
          <g data-build="3"><rect class="box dim" x="20" y="356" width="520" height="66"/><text class="lab" x="40" y="383">05 · External, behind interfaces</text><text class="s" x="40" y="409">AI providers · messaging · store pages</text></g>
          <g data-build="4">
            <path class="dimline" d="M580 20 V422 M572 20 H588 M572 422 H588"/>
            <path class="wire thin" d="M20 448 H540"/>
            <text class="lab" x="20" y="464">five tiers · one laptop · one API</text>
          </g>
        </svg>
      </figure>
    </div>
    <dl class="tblock" data-build="4">
      <div><dt>Drawn by</dt><dd>Ghazi Slema</dd><dd class="sub">Bachelor's degree in Business Information Systems</dd></div>
      <div><dt>School</dt><dd>Esprit School of Business</dd><dd class="sub">Final-year project defence</dd></div>
      <div><dt>Host company</dt><dd><span class="ph">[Company]</span></dd><dd class="sub">Supervisors <span class="ph">[Name]</span> and <span class="ph">[Name]</span></dd></div>
      <div><dt>Academic year</dt><dd><span class="ph">[2026/2027]</span></dd></div>
      <div><dt>Scale</dt><dd>1 : 1 · live local demo</dd><dd class="sub">never deployed, judged on one laptop</dd></div>
    </dl>
  `,
});
