Deck.slide({
  id: "sprint5",
  title: "Sprint 5: the Marché, orders and messages",
  part: "6 · Contributions",
  time: 40,
  notes: `Sprint five, the Marché, which was added on top of the proposal when the screens were designed. Verified stores sell products paid at delivery only; no money ever passes through the site, and delivery stays the store's own carrier. Sorting is neutral: newest, price, or followed stores, never paid. An order is one state machine with an append-only history: the stock cells are locked in one order, so two buyers of the last piece cannot both get it; every move goes through one function that checks a table of allowed transitions. The buyer consents to show her number and address to that store for that order, and each display is logged and shown to her.

Conversations exist only around a product question or an order. A store's message that asks to be paid first, here "payez d'avance 30 DT par D17", is saved with a flag: it is never blocked, but the buyer reads under it that on TrustLinkTN you pay the courier when the parcel is there. She decides.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>§ 6</b>Contributions · Sprint 5</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>A Marché where no money passes through the site, and every step of an order is recorded.</h2>
    <div class="cols-2 fill">
      <figure class="fig uml" data-build="1">
        <div class="img"><img src="../../../report/uml/out/c5-s5-state-order.png" alt="State diagram of a Marché order: placed with the stock taken into pending_confirmation; the store confirms, declines with a reason code, or the buyer cancels or no answer in 24 hours; from confirmed: handed to the courier into shipped, own delivery or pickup into delivered, store cancels, pickup not collected in 3 days into not_picked_up; from shipped: refused at the door, parcel delivered, parcel came back into returned; delivered keeps the buyer's answer received or not and how it went."></div>
        <figcaption><b>Fig. 14</b> · The states of a Marché order: the transition table of order_flow drawn as states; every delay is a setting. <span class="r">Report, Fig. 5.5</span></figcaption>
      </figure>
      <div class="stack">
        <figure class="fig cover grow" data-build="2">
          <div class="img"><img style="object-position:center bottom" src="../../../report/figures/screens/c5-messages.png" data-dark="../../../report/figures/screens/c5-messages-dark.png" alt="The Messages page: a question about a denim jacket to the store Mode Sfax, the store's answer asking to pay 30 DT in advance by D17, and under it the warning Cette boutique demande un paiement avant la livraison, with the line that the message is not blocked and the buyer decides."></div>
          <figcaption><b>Fig. 15</b> · A conversation about a product: the pay-first message stays, flagged with a warning for the buyer. <span class="r">Report, Fig. 5.10</span></figcaption>
        </figure>
        <ul class="facts tight" data-build="3">
          <li>Paid at delivery only; the store's own carrier; sorting by <b>Nouveautés, Prix, Suivies</b>, never paid.</li>
          <li>Stock locked with <b>SELECT … FOR UPDATE</b> in one order; one function <b>order_flow.move()</b> for every move.</li>
          <li>Pay-first phrases: a setting of 34 phrases in French, English, Arabic and Derja; <b>a warning, never a block</b>.</li>
        </ul>
      </div>
    </div>
    <footer class="foot"><span class="cite">[79] PostgreSQL locking · [80] partial indexes · [81] full-text search</span><span class="ref">Report, §5.1, Tables 5.2–5.3, Fig. 5.2–5.4</span></footer>
  `,
});
