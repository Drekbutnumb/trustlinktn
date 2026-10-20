Deck.slide({
  id: "moderator",
  class: "s-mod",
  title: "A person decides",
  part: "The solution",
  time: 45,
  notes: `A person makes every decision. When a moderator approves a claim, the system asks one question: does the reported target appear in the evidence? Here the box reads "La cible signalée apparaît dans les preuves", with the handle of the reported page. Without this tick, the API refuses the approval.

This matters, because after approval the reported side sees the original files, so a wrong number must never expose a stranger.

Every decision carries a reason, and the dialog says it: this decision is not undone here; a change goes through an appeal to another moderator. Before a file goes public, the moderator also checks the proposed masks: solid boxes, no metadata, and the original never changes.`,
  html: String.raw`
    <header class="mast"><span><b class="n">09</b>Moderation</span><span class="brand">TrustLink<b>TN</b></span></header>
    <h2 class="head">A person decides, <em>on what the evidence shows</em>.</h2>
    <div class="g fill">
      <ol class="facts c6">
        <li data-build="1"><span class="k">01</span><div><b>The target must be in the evidence</b><p>Without the tick, the API refuses the approval.</p></div></li>
        <li data-build="2"><span class="k">02</span><div><b>Every decision has a reason</b><p>Changes go through an appeal to another moderator.</p></div></li>
        <li data-build="3"><span class="k">03</span><div><b>Masks are checked before publishing</b><p>Solid boxes, no metadata. The original file never changes.</p></div></li>
      </ol>
      <figure class="figure zoom c6" data-build="1">
        <img src="../../../report/figures/screens/c3-mod-case.png" data-dark="../../../report/figures/screens/c3-mod-case-dark.png" alt="The moderator's approval dialog Approuver la réclamation: the box La cible signalée apparaît dans les preuves is ticked for the reported page, with an optional classification, an internal note, and the reminder that the decision is not undone here but through an appeal.">
        <figcaption>Website · Modération › approve a claim · the dialog “Approuver la réclamation”</figcaption>
      </figure>
    </div>
    <p class="src"><span>Source: report, Figure 3.16 · A claim case opened by a moderator; Table 3.6 · Review a claim</span><span>Staff only</span></p>
  `,
});
