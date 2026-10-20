Deck.slide({
  id: "end",
  class: "s-end",
  title: "Questions",
  part: "End",
  time: 20,
  notes: `Thank you. I will take questions now.

The diagram is there for the questions: a claim starts private with a photo, passes the required checks to become public with weight zero (Non vérifié), can be fast-tracked to Revue finale, and only counts in the score once a moderator confirmed it. A dismissal or a withdrawal keeps the history.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">05</span>End</p>
    <h2>Thank you. Questions?</h2>
    <p class="lead" data-build="1">The road of a claim, for the questions: private, then public with weight zero, then verified by a moderator.</p>
    <figure class="figure contain fill" data-build="2">
      <img src="../../../report/uml/out/c4-state-public.png" alt="State diagram of a claim: Private, Non vérifié, Revue finale, Vérifié par un modérateur, Removed, with the transitions filed with a photo, required checks passed, fast-track conditions, moderator approves, Confirmer, Retirer and dismissed.">
    </figure>
    <p class="foot" data-build="3"><span>Esc or G: overview · P: presenter · F: full screen</span><span class="brand">TrustLink<b>TN</b></span></p>
  `,
});
