Deck.slide({
  id: "q1",
  class: "s-q",
  title: "Q1 · Fake or coordinated claims",
  part: "Appendix",
  time: 0,
  notes: `Several layers work together. A claim needs a photo. Automatic checks look for the target and the amount in the files and flag reused files: the same SHA-256, or a near-identical picture whose numbers agree. The moderator must confirm that the target appears in the evidence.

Reporters linked by an identity group, a device, an evidence file, a near-identical photo or one network address form one independence group, so coordinated reports count once. Each reporter has a credibility score that starts at 0.5; manipulated evidence costs 0.5 and a strike, and three strikes suspend filing for ninety days.

Every hour the watcher looks for claim spikes and new accounts filing on one target; while its alert is open, the top tier is not proposed. The abuse lab runs seven such attacks through the real services, and all seven are stopped.`,
  html: String.raw`
    <header class="mast"><span><b class="n">Q1</b>Appendix · Abuse</span><span class="brand">TrustLink<b>TN</b></span></header>
    <h2 class="head">What stops fake or <em>coordinated</em> claims?</h2>
    <button type="button" class="back" data-go="qa">All questions</button>
    <ol class="funnel fill">
      <li data-build="1"><span class="k">01</span><b>A photo is mandatory</b><span>No claim without a photo or a screenshot.</span></li>
      <li data-build="1"><span class="k">02</span><b>Proof checks</b><span>Target and amount read in the files; no reused file (SHA-256, or a near copy with the same numbers).</span></li>
      <li data-build="1"><span class="k">03</span><b>The target in the evidence</b><span>A moderator ticks it, or the approval is refused.</span></li>
      <li data-build="2"><span class="k">04</span><b>Independence groups</b><span>One identity group, device, file, near-copy photo or network address counts once.</span></li>
      <li data-build="2"><span class="k">05</span><b>Reporter credibility</b><span>Starts at 0.5; manipulated evidence costs 0.5 and a strike.</span></li>
      <li data-build="2"><span class="k">06</span><b>Sanctions</b><span>Three strikes suspend filing for 90 days. No sanction ever blocks the right of reply.</span></li>
      <li data-build="3" class="hot"><span class="k">07</span><b>A moderator decides</b><span>The watcher alerts on spikes and new accounts filing together; the top tier waits while an alert is open.</span></li>
    </ol>
    <p class="src"><span>Source: report, Chapter 3 · Credibility and sanctions; Chapter 4 · Abuse lab</span><span>7 attacks run through the real services: all 7 stopped</span></p>
  `,
});
