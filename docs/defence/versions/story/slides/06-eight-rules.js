Deck.slide({
  id: "rules",
  class: "s-rules",
  title: "Eight rules the story obeys",
  part: "Act I · The deposit",
  time: 50,
  notes: `Before the story goes on, the eight rules it obeys. Each one is enforced in the code, not only in the screens, and each has its own guarantee test.

Evidence is mandatory: a claim needs a photo or a screenshot, and a database trigger refuses a thread entry without a file. Facts, never labels: counts, dates, answers and outcomes; label words are refused everywhere. Threads are controlled: entries are never edited, claims never deleted. Disputes against stores and delivery companies are public; people stay lookup-only. The AI assists and never decides. The platform is two-sided, but only verified stores report buyers, in private. Personal data is protected: numbers are kept as an HMAC and a ciphertext, originals go to the parties and staff only. And the score stays internal: no API returns the number; the public sees tiers that describe the evidence.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Act I</span>What the story obeys</p>
    <h2>Eight rules, enforced in the code.</h2>
    <div class="rules fill">
      <article class="card flat rl" data-build="1"><div><span class="r">R1</span><h3>Evidence is mandatory</h3><p>A photo or a screenshot for every claim. Every thread entry needs a file.</p></div><span class="by">claim_min_photos</span></article>
      <article class="card flat rl" data-build="1"><div><span class="r">R2</span><h3>Facts, never labels</h3><p>Counts, dates, answers, outcomes. Label words are refused everywhere.</p></div><span class="by">label_words</span></article>
      <article class="card flat rl" data-build="1"><div><span class="r">R3</span><h3>Controlled threads</h3><p>Turns with deadlines. Entries never edited, claims never deleted.</p></div><span class="by">PostgreSQL triggers</span></article>
      <article class="card flat rl" data-build="1"><div><span class="r">R4</span><h3>Public vs private</h3><p>Stores and delivery companies: public threads. People: lookup only.</p></div><span class="by">public_disputes</span></article>
      <article class="card flat rl" data-build="2"><div><span class="r">R5</span><h3>The AI assists</h3><p>It reads, checks and may fast-track with weight 0. A moderator decides.</p></div><span class="by">router risk levels</span></article>
      <article class="card flat rl" data-build="2"><div><span class="r">R6</span><h3>Two-sided</h3><p>Buyers report stores. Only verified stores report buyers, in private.</p></div><span class="by">has_verified_store</span></article>
      <article class="card flat rl" data-build="2"><div><span class="r">R7</span><h3>Protected data</h3><p>Numbers kept as an HMAC and a ciphertext. Originals: parties and staff only.</p></div><span class="by">evidence visibility</span></article>
      <article class="card flat rl" data-build="2"><div><span class="r">R8</span><h3>An internal score</h3><p>No API returns the number. The public sees evidence-state tiers.</p></div><span class="by">a test on every route</span></article>
    </div>
  `,
});
