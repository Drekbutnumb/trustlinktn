Deck.slide({
  id: "dispute",
  class: "s-dispute",
  title: "A public dispute",
  part: "The solution",
  time: 45,
  notes: `Here is a real page of the demo, with an invented store, Mode Sfax, and the case TL-2026-0626.

First, the band at the top: the state describes the evidence, here Vérifié par un modérateur. It is never a label on the store.

Second, the buyer is only "Acheteur". Names, numbers and addresses are masked in the text, you see the black boxes, and the photos are copies whose masking a moderator confirmed. The originals stay private.

Third, the store answers in the same thread, turn one, with its own proof: here, that the parcel contained the right size, with the delivery slip and a photo at departure.

So the facts about the store are public, and the people stay private.`,
  html: String.raw`
    <header class="mast"><span><b class="n">08</b>In the product</span><span class="brand">TrustLink<b>TN</b></span></header>
    <h2 class="head">A public dispute shows facts, <em>not a verdict</em>.</h2>
    <div class="g fill">
      <ol class="facts c5">
        <li data-build="1"><span class="k">01</span><div><b>The state describes the evidence</b><p>Non vérifié, Revue finale or Vérifié par un modérateur. Never a label on the store.</p></div></li>
        <li data-build="2"><span class="k">02</span><div><b>People are masked</b><p>The buyer is “Acheteur”. Names, numbers and addresses are hidden; the originals stay private.</p></div></li>
        <li data-build="3"><span class="k">03</span><div><b>The store answers with proof</b><p>In the same thread, turn by turn, before any outcome.</p></div></li>
      </ol>
      <figure class="figure c7" data-build="1">
        <img src="../../../report/figures/screens/c4-public-dispute.png" data-dark="../../../report/figures/screens/c4-public-dispute-dark.png" alt="The public dispute page of the demo store Mode Sfax: the state Vérifié par un modérateur, the buyer shown as Acheteur, the type, amount, order date and case number TL-2026-0626, masked words in the story, two masked photos, and the store's answer in turn one.">
        <figcaption>Website · a public dispute, read without an account · demo store Mode Sfax · TL-2026-0626</figcaption>
      </figure>
    </div>
    <p class="src"><span>Source: report, Figure 4.6 · A public dispute, read without an account</span><span>Masked copies only; originals never public</span></p>
  `,
});
