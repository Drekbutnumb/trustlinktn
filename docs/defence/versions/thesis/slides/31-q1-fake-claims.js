Deck.slide({
  id: "q1",
  title: "Q1 · Fake or coordinated claims",
  part: "Appendix",
  time: 0,
  notes: `Several layers work together. A claim needs a photo. The automatic checks look for the target and the amount in the files and flag a reused file: the same SHA-256, or a near-identical picture whose numbers agree. The moderator must confirm that the target appears in the evidence, or the approval is refused. Reporters linked by an identity group, a device, an evidence file, a near-identical photo or one network address form one independence group, so coordinated reports count once. Each reporter has a credibility that starts at 0.5; manipulated evidence costs 0.5 and a strike, and three strikes suspend filing for ninety days. Every hour the watcher looks for claim spikes and new accounts filing together, and while its alert is open the top tier is not proposed. The abuse lab runs seven such attacks through the real services, and all seven are stopped.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>Q1</b>Appendix · Abuse</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>What stops fake or coordinated claims? Seven layers, and a person at the end.</h2>
    <div class="cols-3-2 fill">
      <ol class="funnel" data-build="1">
        <li style="--w:100%"><span class="n">01</span><b>A photo is mandatory</b><em>No claim without a photo or a screenshot.</em></li>
        <li style="--w:96%"><span class="n">02</span><b>Proof checks</b><em>Target and amount read in the files; no reused file (SHA-256, or a near copy whose numbers agree).</em></li>
        <li style="--w:92%"><span class="n">03</span><b>The target in the evidence</b><em>A moderator ticks it, or the approval is refused.</em></li>
        <li style="--w:88%"><span class="n">04</span><b>Independence groups</b><em>One identity group, device, file, near-identical photo or network address counts once.</em></li>
        <li style="--w:84%"><span class="n">05</span><b>Reporter credibility</b><em>Starts at 0.5; manipulated evidence costs 0.5 and a strike.</em></li>
        <li style="--w:80%"><span class="n">06</span><b>Sanctions</b><em>Three strikes suspend filing for 90 days.</em></li>
        <li style="--w:76%" class="hot"><span class="n">07</span><b>A moderator decides</b><em>The hourly watcher alerts on spikes and new accounts filing together.</em></li>
      </ol>
      <figure class="fig cover" data-build="2">
        <div class="img"><img src="../../../report/figures/screens/c3-mod-identity-graph.png" data-dark="../../../report/figures/screens/c3-mod-identity-graph-dark.png" alt="An identity group drawn as a graph in Modération › Identités: the renamed TikTok handles of the demo store BestDeals, the chat number and the parcel-label number linked by proof, and two dashed suggested links to pages of other groups, one selected with the buttons Refuser and Confirmer le lien."></div>
        <figcaption><b>Fig. 20</b> · An identity group as a graph: proof links join; a suggested link (dashed) waits for a moderator. <span class="r">Report, Fig. 3.19</span></figcaption>
      </figure>
    </div>
    <footer class="foot"><span class="cite">Abuse lab: 7 attacks through the real services, all 7 stopped; 15 tests</span><span class="back" data-go="qa">All questions</span></footer>
  `,
});
