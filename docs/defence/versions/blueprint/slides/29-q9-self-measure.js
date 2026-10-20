Deck.slide({
  id: "q9",
  class: "s-q",
  title: "Q9 · What the platform measures",
  part: "Appendix",
  time: 0,
  notes: `The platform measures whether it keeps its promises, with counts only: how often the reported side answered, outcomes and appeals, what happened to the fast-tracks, the abuse the rules stopped, and orders that came after a store check.

Moderators see exact counts. Everyone sees the public transparency page, where any count under five reads moins de 5. It never shows a person, a list or a store ranking. In the demo these numbers come from the demo data, so they show how it is measured, not real-world impact.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Q9</span>Appendix · Measured</p>
    <h2>What does the platform measure about itself?</h2>
    <div class="cols-3-2 fill">
      <ul class="qlist tight" data-build="1">
        <li><span class="k">Answers</span><span>Claims whose reported side was asked to answer, answered, answered before the deadline; the median hours to the first answer.</span></li>
        <li><span class="k">Outcomes</span><span>Closed claims by type and outcome category. Appeals filed, decided, changed or kept.</span></li>
        <li><span class="k">The AI path</span><span>Fast-tracked claims confirmed, pulled back or waiting. Non vérifié disputes later verified or pulled back.</span></li>
        <li><span class="k">Abuse stopped</span><span>Label words and numbers refused, reused files, edit signs, strikes, look-alike checks, pay-first warnings.</span></li>
        <li><span class="k">Before buying</span><span>Store lookups, and orders whose buyer had checked the store first.</span></li>
      </ul>
      <div class="stack sm">
        <article class="card" data-build="2"><p class="spec"><b>Staff</b> · Modération › Impact</p><p class="small soft">Exact counts, over 30, 90 or 365 days, or since the start.</p></article>
        <article class="card" data-build="3"><p class="spec"><b>Everyone</b> · /transparency</p><p class="small soft">No sign-in. A count under 5 reads “moins de 5”; 0 is shown. Cached 10 minutes.</p></article>
        <article class="card" data-build="4"><p class="spec"><b>Abuse lab</b> · dev only</p><p class="small soft">7 attacks through the real services, rolled back after: all 7 stopped. The same scenarios run as 15 tests.</p></article>
      </div>
    </div>
    <p class="qfoot" data-build="5"><b>Counts only: never a person, a list or a store ranking.</b> In the demo, every number comes from the demo data.</p>
    <button type="button" class="backlink" data-go="qa">All questions</button>
  `,
});
