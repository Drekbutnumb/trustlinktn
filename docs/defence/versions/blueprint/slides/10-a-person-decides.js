Deck.slide({
  id: "moderator",
  class: "s-mod",
  title: "A person decides",
  part: "The claim pipeline",
  time: 50,
  notes: `A person makes every decision. On the right is the real panel of a case, Vérifications automatiques, with the twelve checks: eleven passed, none failed, one without result, the claim type read by the model at one hundred percent, published by the fast track, computed by the rules alone without an external AI.

When a moderator approves a claim, the system asks one question: does the reported target appear in the evidence? Without this tick the API refuses the approval. This matters, because after approval the reported side sees the original files, so a wrong number must never expose a stranger.

Every decision has a written reason, and a change goes through an appeal to another moderator, once, within seven days. Before a file goes public, the moderator checks the proposed masks: the published copy has solid boxes and no metadata, and the original never changes.

And each check line has two buttons, Juste and Faux. A verdict never changes the claim; it is stored as feedback, counted on the AI dashboard and used as a training signal.`,
  html: String.raw`
    <div class="cols-3-2 shot fill">
      <div class="stack">
        <p class="eyebrow"><span class="idx">10</span>Moderation</p>
        <h2>A person decides, on what the evidence shows.</h2>
        <ol class="calls">
          <li data-build="1"><span class="n">1</span><div><h3>The target must be in the evidence</h3><p>Without the tick <span class="mono">confirm_target</span>, the API refuses the approval: a wrong number never exposes a stranger.</p></div></li>
          <li data-build="2"><span class="n">2</span><div><h3>Every decision has a written reason</h3><p>A change goes through an appeal to another moderator, once, within 7 days.</p></div></li>
          <li data-build="3"><span class="n">3</span><div><h3>Masks are checked before publishing</h3><p>Solid boxes, no metadata. The original file never changes.</p></div></li>
          <li data-build="4"><span class="n">4</span><div><h3>Each finding gets a verdict</h3><p><span class="mono">Juste</span> or <span class="mono">Faux</span> on every check line: feedback and a training signal, never a change to the claim.</p></div></li>
        </ol>
      </div>
      <figure class="figure" data-build="1">
        <img src="../../../report/figures/screens/c4-case-checks.png" data-dark="../../../report/figures/screens/c4-case-checks-dark.png" alt="The Vérifications automatiques panel of a case: the type Précommande jamais livrée, 11 checks passed, 0 failed, 1 without result, each check with its weight, the evidence it cites and the buttons Juste and Faux.">
        <figcaption>Staff · a case · Vérifications automatiques: 11 passed, 0 failed, 1 without result · checks@v3 · demo data</figcaption>
      </figure>
    </div>
  `,
});
