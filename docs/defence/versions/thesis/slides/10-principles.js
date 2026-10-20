Deck.slide({
  id: "principles",
  title: "Eight principles enforced in the code",
  part: "5 · Design",
  time: 45,
  notes: `Eight principles guide the whole product, and each one is applied in the data model, the services and the screens, not only in the words. Evidence is mandatory: a claim needs a photo, and a trigger refuses an entry without a file. Facts, never labels: label words are refused everywhere. Disputes are controlled threads: turns with deadlines, entries never edited, claims never deleted. Disputes against stores and delivery companies are public; people stay private, lookup only. The AI assists and never decides. The platform is two-sided, but only a verified store reports a buyer. Personal data is protected: numbers kept as a keyed hash and a ciphertext. And the score stays internal: no API returns the number, and a test checks every route.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>§ 5</b>Requirements and global design</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>Eight principles, applied in the data model, the services and the screens.</h2>
    <div class="rules fill">
      <article class="card" data-build="1"><span class="r">R1</span><h3>Evidence is mandatory</h3><p>A claim needs a photo or a screenshot; every thread entry needs a file.</p><span class="by">claim_min_photos · deferred trigger</span></article>
      <article class="card" data-build="1"><span class="r">R2</span><h3>Facts, never labels</h3><p>Counts, dates, answers and outcomes. Label words are refused in every text.</p><span class="by">label_words setting</span></article>
      <article class="card" data-build="1"><span class="r">R3</span><h3>Controlled threads</h3><p>Turns with deadlines. Entries are never edited, claims never deleted.</p><span class="by">PostgreSQL triggers</span></article>
      <article class="card" data-build="1"><span class="r">R4</span><h3>Public versus private</h3><p>Stores and delivery companies: public threads. People: lookup only, never listed.</p><span class="by">public_disputes.py</span></article>
      <article class="card" data-build="2"><span class="r">R5</span><h3>The AI assists, never decides</h3><p>It reads, checks and may fast-track with weight 0. A moderator decides.</p><span class="by">router risk levels</span></article>
      <article class="card" data-build="2"><span class="r">R6</span><h3>Two-sided</h3><p>Buyers report stores. Only a verified store reports a buyer, privately.</p><span class="by">has_verified_store</span></article>
      <article class="card" data-build="2"><span class="r">R7</span><h3>Protected data</h3><p>Numbers kept as an HMAC and a ciphertext. Originals: parties and staff only.</p><span class="by">EvidenceViewer</span></article>
      <article class="card" data-build="2"><span class="r">R8</span><h3>An internal score</h3><p>No API returns the number. The public sees evidence-state tiers.</p><span class="by">a guarantee test on every route</span></article>
    </div>
    <footer class="foot"><span class="cite">Each principle has its own guarantee test across the whole API</span><span class="ref">Report, §1.5.1 Principles</span></footer>
  `,
});
