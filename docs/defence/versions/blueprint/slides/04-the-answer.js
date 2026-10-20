Deck.slide({
  id: "answer",
  class: "s-answer",
  title: "The answer in one sentence",
  part: "Problem",
  time: 50,
  notes: `My answer in one sentence: reports become claims with evidence, handled as dispute threads with a right of reply, and shown as facts.

This gives three uses. A buyer checks a store by its link before paying, without an account. A verified store checks a buyer's full number before shipping and gets a private, watermarked report. And whoever is reported answers with proof, in the same thread, before a deadline.

On the right is the real landing page of the website: Vérifiez avant de payer, Vérifiez avant d'expédier, and the scan box where a store link is pasted. The demo store in the box, chic.store.demo, is invented.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">04</span>The answer</p>
    <h2 class="statement">Reports become <em>claims with evidence</em>, handled as dispute threads with a <em>right of reply</em>, and shown as <em>facts</em>.</h2>
    <div class="cols-2-3 fill">
      <div class="uses">
        <article class="card use" data-build="1"><p class="spec"><b>01</b> · Before paying</p><h3>Check a store</h3><p>A buyer pastes a store's link. Facts only, no account needed.</p></article>
        <article class="card use" data-build="2"><p class="spec"><b>02</b> · Before shipping</p><h3>Check a buyer</h3><p>A verified store enters a buyer's full number. A private, watermarked report.</p></article>
        <article class="card use" data-build="3"><p class="spec"><b>03</b> · When reported</p><h3>Answer with proof</h3><p>The reported side replies in the same thread, with its own evidence, before a deadline.</p></article>
      </div>
      <figure class="figure" data-build="2">
        <img src="../../../report/figures/screens/c1-landing.png" data-dark="../../../report/figures/screens/c1-landing-dark.png" alt="The landing page of the website: Vérifiez avant de payer, Vérifiez avant d'expédier, the scan box with a demo store link, and the scan console listing verified reports, linked identity, reused photos and answers.">
        <figcaption>Website · landing page · the scan box takes a store link; stores need no sign-in, numbers need an account confirmed by an SMS code</figcaption>
      </figure>
    </div>
  `,
});
