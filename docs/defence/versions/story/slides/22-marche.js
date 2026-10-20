Deck.slide({
  id: "marche",
  class: "s-scene",
  title: "The Marché",
  part: "Act VII · Paid at delivery",
  time: 50,
  notes: `The Marché was added on top of the proposal. Only verified stores sell on it. Nothing is paid through the site: the buyer pays the courier when the parcel is there, and the store ships with its own carrier account. Sorting is neutral, newest, price or followed stores, and never paid. A store's level is computed the same way whether it sells here or only on Instagram.

This is the Marché seen by the demo buyer, Amira: a linen dress at 89 dinars, 89 plus 7 of delivery, 96 to give the courier, and on the right her current order, which arrives on Tuesday.

Conversations exist only around a product or an order. On the phone, a store answers a question about a jacket and asks to be paid thirty dinars first through D17. The message is not blocked. Amira reads a warning: on TrustLinkTN you pay the courier when the parcel is there; this message is not blocked, you decide. Thirty-four phrases in French, English, Arabic and Derja are recognised, with Arabizi digits read as letters.`,
  html: String.raw`
    <header class="sc-head">
      <div>
        <p class="eyebrow"><span class="idx">Act VII</span>The Marché and Messages<span class="chip">Amira</span></p>
        <h2>A market where no money passes through.</h2>
        <p class="vo" data-build="3">A store that asks to be paid first is flagged, never blocked: "vous décidez".</p>
      </div>
      <ul class="list">
        <li data-build="1"><b>Verified stores sell;</b> the buyer pays the courier; the store ships with its own carrier.</li>
        <li data-build="2"><b>Neutral sorting:</b> newest, price, followed stores. Nothing paid, never "recommended".</li>
        <li data-build="3"><b>Conversations only around a product or an order.</b> 34 "pay first" phrases are recognised.</li>
      </ul>
    </header>
    <div class="sc-stage">
      <figure class="figure sc-web" data-build="1">
        <img src="../../../report/figures/screens/c5-market.png" data-dark="../../../report/figures/screens/c5-market-dark.png" alt="The Marché seen by the demo buyer @amira: recent products, a linen dress at 89 DT with 89 + 7 livraison = 96 DT au livreur, the order card Elle arrive mardi, and the column Acheter ici c'est: paiement à la livraison, toujours.">
        <figcaption>Website · Marché, signed in as the demo buyer @amira · 89 + 7 livraison = 96 DT au livreur</figcaption>
      </figure>
      <div class="phone sc-phone" data-build="2">
        <img src="../../../report/figures/screens/c5-messages-app.png" data-dark="../../../report/figures/screens/c5-messages-app-dark.png" alt="Messages in the Android app: a question about a denim jacket, the store's answer asking for 30 DT in advance by D17, and the warning that the store asks to be paid before delivery and that the message is not blocked.">
        <span class="chip">Phone app · Messages</span>
      </div>
    </div>
  `,
});
