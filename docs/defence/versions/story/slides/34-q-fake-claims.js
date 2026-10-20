Deck.slide({
  id: "q1",
  class: "s-q",
  title: "Q1 · Fake or coordinated claims",
  part: "Appendix · Questions",
  time: 0,
  notes: `Several layers work together. A claim needs a photo. Automatic checks look for the target and the amount in the files and flag reused files: the same SHA-256, or a near-identical picture whose numbers agree. The moderator must confirm that the target appears in the evidence. Reporters linked by an identity group, a device, an evidence file, a near-identical photo or one network address form one independence group, so coordinated reports count once. Each reporter has a credibility score, and manipulated evidence costs a strike; three strikes suspend filing for ninety days. Every hour the watcher looks for claim spikes and new accounts filing on one target; while its alert is open, the top tier is not proposed. The abuse lab runs seven such attacks through the real services, and all seven are stopped.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Q1</span>Appendix · abuse</p>
    <h2>What stops fake or coordinated claims?</h2>
    <ol class="funnel">
      <li style="--w:100%"><span>01</span><b>A photo is mandatory</b><em>No claim without a photo or a screenshot.</em></li>
      <li style="--w:96%"><span>02</span><b>Proof checks</b><em>Target and amount read in the files; no reused file (SHA-256, or a near copy with the same numbers).</em></li>
      <li style="--w:92%"><span>03</span><b>The target in the evidence</b><em>A moderator ticks it, or the approval is refused.</em></li>
      <li style="--w:88%"><span>04</span><b>Independence groups</b><em>One identity group, device, file, near-copy photo or network address counts once.</em></li>
      <li style="--w:84%"><span>05</span><b>Reporter credibility</b><em>Starts at 0.5; manipulated evidence costs 0.5 and a strike.</em></li>
      <li style="--w:80%"><span>06</span><b>Sanctions</b><em>Three strikes suspend filing for 90 days.</em></li>
      <li style="--w:76%" class="hot"><span>07</span><b>A moderator decides</b><em>The watcher alerts on spikes and new accounts filing together. Abuse lab: 7 attacks, 7 stopped.</em></li>
    </ol>
    <button type="button" class="back" data-go="qa">All questions</button>
  `,
});
