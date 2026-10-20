Deck.slide({
  id: "solution",
  class: "s-solution",
  title: "The solution",
  part: "The solution",
  time: 40,
  notes: `My answer in one sentence: reports become claims with evidence, handled as dispute threads with a right of reply, and shown as facts.

This gives three uses. Before paying, a buyer pastes a store's link and reads its facts, without an account. Before shipping, a verified store enters a buyer's full number and gets a private, watermarked report. And when reported, the other side answers with proof, in the same thread, before a deadline.

On the right is the landing page of the website: Vérifiez avant de payer, Vérifiez avant d'expédier, with the scan box for a store link.`,
  html: String.raw`
    <header class="mast"><span><b class="n">05</b>The solution</span><span class="brand">TrustLink<b>TN</b></span></header>
    <h2 class="head">Claims <em>with evidence</em>, threads with a right of reply, shown as facts.</h2>
    <div class="g fill">
      <ol class="facts c5">
        <li data-build="1"><span class="k">01</span><div><b>Before paying: check a store</b><p>A buyer pastes the store's link. Facts only, no account needed.</p></div></li>
        <li data-build="2"><span class="k">02</span><div><b>Before shipping: check a buyer</b><p>A verified store enters the buyer's full number. A private, watermarked report.</p></div></li>
        <li data-build="3"><span class="k">03</span><div><b>When reported: answer with proof</b><p>The reported side replies in the same thread, with its own evidence, before a deadline.</p></div></li>
      </ol>
      <figure class="figure c7" data-build="2">
        <img src="../../../report/figures/screens/c1-landing.png" data-dark="../../../report/figures/screens/c1-landing-dark.png" alt="The landing page of the website: Vérifiez avant de payer, Vérifiez avant d'expédier, the scan box with a store link, and the scan console listing verified reports, linked identity, reused photos, answers and resolutions.">
        <figcaption>Website · landing page · the scan box takes a store link</figcaption>
      </figure>
    </div>
    <p class="src"><span>Source: report, Chapter 1 · Proposed solution</span><span>Website and Android app on one API, /api/v1</span></p>
  `,
});
