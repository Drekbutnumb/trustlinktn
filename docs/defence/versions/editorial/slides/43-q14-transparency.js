Deck.slide({
  id: "q14",
  class: "s-q",
  title: "Q14 · Impact and transparency",
  part: "Appendix",
  time: 0,
  notes: `The platform measures whether it keeps its promises, with counts only. How often the reported side was asked to answer, how often it answered, and before the deadline, with the median time to the first answer. Outcomes by claim type, and appeals that changed or kept a decision. What happened to the AI's fast-tracks and to the disputes published as Non vérifié. The abuse that the rules stopped. And how many orders came from a buyer who checked the store first.

Moderators see the exact counts. Everyone sees the public Transparence page without signing in, where any count under five reads "moins de 5", so nobody can be singled out. It never shows a person, a list or a ranking of stores. In the demo these numbers come from the demo data. The abuse lab runs seven attacks through the real services; all seven are stopped, and the same scenarios run as fifteen tests.`,
  html: String.raw`
    <header class="mast"><span><b class="n">Q14</b>Appendix · Measured</span><span class="brand">TrustLink<b>TN</b></span></header>
    <h2 class="head">What does the platform <em>measure about itself</em>?</h2>
    <button type="button" class="back" data-go="qa">All questions</button>
    <div class="g fill">
      <ul class="qlist c7">
        <li data-build="1"><span class="k">Answers</span><span>Reported sides asked to answer, answered, before the deadline; the median hours to the first answer.</span></li>
        <li data-build="1"><span class="k">Outcomes</span><span>Closed claims by type and outcome. Appeals filed, decided, changed or kept.</span></li>
        <li data-build="2"><span class="k">The AI path</span><span>Fast-tracked claims confirmed, pulled back or waiting. Non vérifié disputes later verified or pulled back.</span></li>
        <li data-build="2"><span class="k">Abuse stopped</span><span>Label words and numbers refused, reused files, edit signs, strikes, look-alike checks, pay-first warnings.</span></li>
        <li data-build="3"><span class="k">Before buying</span><span>Store lookups, and orders whose buyer had checked the store first.</span></li>
      </ul>
      <div class="c5 qcards" style="grid-template-columns:1fr;gap:22px">
        <article data-build="1"><h3>Staff · Modération › Impact</h3><p>Exact counts, over 30, 90 or 365 days, or since the start.</p></article>
        <article data-build="2"><h3>Everyone · /transparency</h3><p>No sign-in. A count under 5 reads “moins de 5”. Never a person, a list or a ranking of stores.</p></article>
        <article data-build="3"><h3>Abuse lab · demo tools only</h3><p>7 attacks through the real services, rolled back after: all 7 stopped. The same scenarios run as 15 tests.</p></article>
      </div>
    </div>
    <p class="src"><span>Source: report, Chapter 4 · Impact and transparency numbers; Abuse lab</span><span>In the demo, every count comes from the demo data</span></p>
  `,
});
