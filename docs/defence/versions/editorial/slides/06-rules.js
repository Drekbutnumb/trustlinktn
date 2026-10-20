Deck.slide({
  id: "rules",
  class: "s-rules",
  title: "Eight rules",
  part: "The solution",
  time: 50,
  notes: `Eight rules guide the whole product, and each one is enforced in the code, not only in the screens.

Evidence is mandatory: a claim needs a photo or a screenshot, and a database trigger refuses a thread entry without a file. Facts, never labels: label words are refused everywhere. Threads are controlled: turns with deadlines, entries never edited, claims never deleted. Disputes against stores and delivery companies are public; people stay lookup-only.

The AI assists: it may fast-track with weight zero, a moderator decides. The platform is two-sided, but only verified stores report buyers, in private. Personal data is protected: numbers kept as an HMAC and a ciphertext. And the score stays internal: no API returns the number, the public sees tiers. Each rule has its own guarantee test.`,
  html: String.raw`
    <header class="mast"><span><b class="n">06</b>Principles</span><span class="brand">TrustLink<b>TN</b></span></header>
    <h2 class="head">Eight rules, <em>enforced in the code</em>.</h2>
    <div class="rules fill">
      <article class="rl" data-build="1"><span class="k">R1</span><h3>Evidence is mandatory</h3><p>A photo or screenshot per claim, a file per entry.</p><span class="by">claim_min_photos · a trigger</span></article>
      <article class="rl" data-build="1"><span class="k">R2</span><h3>Facts, never labels</h3><p>Counts, dates, answers, outcomes. Label words are refused.</p><span class="by">label_words</span></article>
      <article class="rl" data-build="1"><span class="k">R3</span><h3>Controlled threads</h3><p>Turns with deadlines. Entries never edited, claims never deleted.</p><span class="by">PostgreSQL triggers</span></article>
      <article class="rl" data-build="1"><span class="k">R4</span><h3>Public vs private</h3><p>Stores and delivery companies: public. People: lookup only.</p><span class="by">public_disputes</span></article>
      <article class="rl" data-build="2"><span class="k">R5</span><h3>The AI assists</h3><p>It may fast-track with weight 0. A moderator decides.</p><span class="by">router risk levels</span></article>
      <article class="rl" data-build="2"><span class="k">R6</span><h3>Two-sided</h3><p>Buyers report stores. Verified stores report buyers, privately.</p><span class="by">has_verified_store</span></article>
      <article class="rl" data-build="2"><span class="k">R7</span><h3>Protected data</h3><p>Numbers as HMAC and ciphertext. Originals: parties and staff.</p><span class="by">evidence visibility</span></article>
      <article class="rl" data-build="2"><span class="k">R8</span><h3>An internal score</h3><p>No API returns the number. The public sees tiers.</p><span class="by">a test on every route</span></article>
    </div>
    <p class="src"><span>Source: report, Chapter 1 · Principles; Chapter 2 · Non-functional requirements</span><span>One guarantee test per rule</span></p>
  `,
});
