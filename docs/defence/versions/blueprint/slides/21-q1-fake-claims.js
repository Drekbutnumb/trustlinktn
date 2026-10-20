Deck.slide({
  id: "q1",
  class: "s-q",
  title: "Q1 · Fake or coordinated claims",
  part: "Appendix",
  time: 0,
  notes: `Several layers work together. A claim needs a photo. Automatic checks look for the target and the amount in the files and flag a reused file. A moderator must confirm that the target appears in the evidence.

Reporters linked by an identity group, a device, a file, a near-identical photo or one network address count once. Credibility starts at 0.5; manipulated evidence costs a strike, and three strikes suspend filing for 90 days. An hourly watcher looks for spikes. The abuse lab runs seven such attacks: all seven are stopped.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Q1</span>Appendix · Abuse</p>
    <h2>What stops fake or coordinated claims?</h2>
    <ol class="funnel fill">
      <li style="--w:100%"><span class="mono">01</span><b>A photo is mandatory</b><span>No claim without a photo or a screenshot.</span></li>
      <li style="--w:96%"><span class="mono">02</span><b>Proof checks</b><span>Target and amount read in the files; no reused file (SHA-256, or a near copy with the same numbers).</span></li>
      <li style="--w:92%"><span class="mono">03</span><b>The target in the evidence</b><span>A moderator ticks it, or the approval is refused.</span></li>
      <li style="--w:88%"><span class="mono">04</span><b>Independence groups</b><span>One identity group, device, file, near-copy photo or network address counts once.</span></li>
      <li style="--w:84%"><span class="mono">05</span><b>Reporter credibility</b><span>Starts at 0.5; manipulated evidence costs 0.5 and a strike.</span></li>
      <li style="--w:80%"><span class="mono">06</span><b>Sanctions</b><span>Three strikes suspend filing for 90 days.</span></li>
      <li style="--w:76%" class="hot"><span class="mono">07</span><b>A moderator decides</b><span>The watcher alerts on spikes and new accounts filing together.</span></li>
    </ol>
    <button type="button" class="backlink" data-go="qa">All questions</button>
  `,
});
