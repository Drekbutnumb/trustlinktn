Deck.slide({
  id: "q11",
  class: "s-q",
  title: "Q11 · The data model",
  part: "Appendix · Questions",
  time: 0,
  notes: `The data model has one hundred forty tables, thirty-six of them lookup tables, created by sixty-three migration files, each with a working downgrade. The global class diagram keeps the seventeen core entities, in two parts. The first part is identity and trust: an Identifier is a node of the graph, a Cluster groups identifiers joined by proof, and a Claim holds its entries and evidence. The second part is commerce: one Order table serves the order book and the Marché, and a Conversation always concerns a product or an order.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Q11</span>Appendix · design</p>
    <h2>The data model?</h2>
    <p class="qfoot">140 tables, 36 of them lookup tables, from 63 migration files, each with a working downgrade. <span>The global class diagram keeps the 17 core entities.</span></p>
    <div class="umls fill">
      <figure class="figure umlcard"><img src="../../../report/uml/out/c2-class-trust.png" alt="Global class diagram, part one: OwnershipPeriod, StoreDetails, User, Profile, Claim, Identifier with its edges, ClaimEntry, Evidence, Cluster and TrustScore."><figcaption>Identity, stores, claims and trust · report, Chapter 2</figcaption></figure>
      <figure class="figure umlcard"><img src="../../../report/uml/out/c2-class-commerce.png" alt="Global class diagram, part two: catalog, orders, conversations and communities around User, Profile, Identifier and Claim."><figcaption>Catalog, orders, messaging and communities · report, Chapter 2</figcaption></figure>
    </div>
    <button type="button" class="back" data-go="qa">All questions</button>
  `,
});
