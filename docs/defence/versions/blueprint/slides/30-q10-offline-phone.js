Deck.slide({
  id: "q10",
  class: "s-q",
  title: "Q10 · A phone without network",
  part: "Appendix",
  time: 0,
  notes: `At the door, the signal is often weak, and payment is cash. So the phone app keeps the last copy of the buyer's own orders, the stores' public facts, her checks and her disputes. It reads the copy only when the network dropped, shows its date, and turns every action off.

It is deleted at sign-out, on an account switch, or with one switch. It never keeps a store's view of a buyer, phone lookups, evidence or staff screens.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Q10</span>Appendix · Engineering</p>
    <h2>A phone without network, at the door?</h2>
    <div class="cols-2-1 fill">
      <ul class="qlist tight" data-build="1">
        <li><span class="k">Kept</span><span>Mes commandes, the orders she opened with their store's public facts, Vos vérifications récentes, Mes litiges.</span></li>
        <li><span class="k">Read</span><span>Only when the network dropped (status 0); a 404 or a 401 shows its own state. <span class="oband">Hors ligne · données du 20/10 à 04:55</span> Actions off.</span></li>
        <li><span class="k">Deleted</span><span>At sign-out, on an account switch, or when “Copie hors ligne sur ce téléphone” is off. At most 30 orders, 30 store facts, 20 reports.</span></li>
        <li><span class="k">Never kept</span><span>A store's view of a buyer, phone lookups, evidence, staff screens.</span></li>
      </ul>
      <figure class="figure contain scroll" data-build="2">
        <img src="../../../report/figures/screens/c5-app-offline-order.png" data-dark="../../../report/figures/screens/c5-app-offline-order-dark.png" alt="The phone app with the network cut: an order of the invented store Chic Store read from the offline copy, under a band saying Hors ligne, données du 20/10 à 04:55, with the total to give the courier and the first steps.">
        <figcaption>Phone app · an order read from the copy: Hors ligne · données du 20/10 à 04:55 · invented store Chic Store</figcaption>
      </figure>
    </div>
    <button type="button" class="backlink" data-go="qa">All questions</button>
  `,
});
