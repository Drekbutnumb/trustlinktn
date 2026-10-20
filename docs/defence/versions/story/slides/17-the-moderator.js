Deck.slide({
  id: "moderator",
  class: "s-scene s-mod",
  title: "The moderator",
  part: "Act V · A person decides",
  time: 55,
  notes: `A person makes every decision. When a moderator approves a claim, the system asks one question: does the reported target appear in the evidence? Here the box reads La cible signalée apparaît dans les preuves, for the demo page electro.bizerte.demo. Without this tick, the API refuses the approval. This matters, because after approval the reported side sees the original files, so a wrong number must never expose a stranger.

Every decision has a written reason, and it cannot be undone here: a change goes through an appeal to another moderator.

On the right, the masking page, Preuves à masquer. The automatic checks proposed three zones on a chat screenshot, two phone numbers and a handle; the sender had hidden two zones herself, which the moderator adopts or discards. The published copy has solid boxes and no metadata. The original file never changes.`,
  html: String.raw`
    <header class="sc-head">
      <div>
        <p class="eyebrow"><span class="idx">Act V</span>Moderation<span class="chip">A moderator</span></p>
        <h2>One tick the API refuses to skip.</h2>
        <p class="vo" data-build="3">Does the reported store appear in the evidence? Without this tick, a wrong number never exposes a stranger.</p>
      </div>
      <ul class="list">
        <li data-build="1"><b>Every decision has a written reason;</b> a change goes through an appeal to another moderator.</li>
        <li data-build="2"><b>Masks are checked before a file goes public:</b> solid boxes, no metadata.</li>
        <li data-build="3"><b>The original file never changes.</b> Staff access is logged, with its reason.</li>
      </ul>
    </header>
    <div class="sc-stage">
      <figure class="figure dialog" data-build="1">
        <img src="../../../report/figures/screens/c3-mod-case.png" data-dark="../../../report/figures/screens/c3-mod-case-dark.png" alt="The moderator's approval dialog Approuver la réclamation: the ticked box La cible signalée apparaît dans les preuves for facebook @electro.bizerte.demo, an optional type and note, and the reminder that this decision is not undone here but through an appeal.">
        <figcaption>Modération › Approuver la réclamation · staff view, demo data</figcaption>
      </figure>
      <figure class="figure mask" data-build="2">
        <img src="../../../report/figures/screens/c3-mod-evidence.png" data-dark="../../../report/figures/screens/c3-mod-evidence-dark.png" alt="The masking page Preuves à masquer: three proposed zones on a chat screenshot, two phone numbers and a handle, two zones already hidden by the sender, and the button Publier la copie masquée.">
        <figcaption>Modération › Preuves à masquer · 3 zones à décider</figcaption>
      </figure>
    </div>
  `,
});
