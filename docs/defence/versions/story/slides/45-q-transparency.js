Deck.slide({
  id: "q12",
  class: "s-q",
  title: "Q12 · What the platform measures",
  part: "Appendix · Questions",
  time: 0,
  notes: `The platform measures whether it keeps its promises, with counts only. How often the reported side was asked to answer, how often it answered, and before the deadline, with the median time to the first answer. Outcomes by claim type, and appeals that changed or kept a decision. What happened to the AI's fast-tracks and to the disputes published as Non vérifié. The abuse that the rules stopped: label words and numbers refused, reused files, edit signs, strikes, checks of look-alike pages, and warnings on stores asking to be paid first. And how many orders came from a buyer who checked the store first.

Moderators see the exact counts. Everyone sees the public Transparence page without signing in, where any count under five reads moins de 5, so nobody can be singled out. It never shows a person, a list or a ranking of stores. In the demo these numbers come from the demo data, so they show how it is measured, not real-world impact. The abuse lab runs seven attacks through the real services; all seven are stopped, and the same scenarios run as fifteen tests.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Q12</span>Appendix · measured</p>
    <h2>What does the platform measure about itself?</h2>
    <div class="two">
      <ul class="qlist tight">
        <li><span>Answers</span><p>Asked, answered, answered in time; the median hours to a first answer.</p></li>
        <li><span>Outcomes</span><p>Closed claims by type and outcome; appeals filed, changed or kept.</p></li>
        <li><span>The AI path</span><p>Fast-tracks confirmed or pulled back; Non vérifié later verified or not.</p></li>
        <li><span>Abuse stopped</span><p>Refused words and numbers, reused files, edit signs, strikes, warnings.</p></li>
        <li><span>Before buying</span><p>Store lookups, and orders whose buyer checked the store first.</p></li>
      </ul>
      <div class="stack sm">
        <article class="card flat"><p class="k">Staff · Modération › Impact</p><p class="small soft">Exact counts, over 30, 90 or 365 days, or since the start.</p></article>
        <article class="card flat"><p class="k">Everyone · /transparency</p><p class="small soft">No sign-in. A count under 5 reads "moins de 5"; 0 is shown. Cached 10 minutes.</p></article>
        <article class="card flat"><p class="k">Abuse lab · dev only</p><p class="small soft">7 attacks through the real services, rolled back after: all 7 stopped. The same scenarios run as 15 tests.</p></article>
      </div>
    </div>
    <p class="qfoot">Counts only: never a person, a list or a store ranking. <span>In the demo, every number comes from the demo data.</span></p>
    <button type="button" class="back" data-go="qa">All questions</button>
  `,
});
