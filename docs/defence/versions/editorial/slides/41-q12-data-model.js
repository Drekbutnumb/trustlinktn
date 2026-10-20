Deck.slide({
  id: "q12",
  class: "s-q",
  title: "Q12 · The data model",
  part: "Appendix",
  time: 0,
  notes: `The data model has one hundred forty tables, thirty-six of them lookup tables, created by sixty-three migration files, each with a working downgrade; the last one, 0065, only joins the heads of five parallel branches. The global class diagram keeps the seventeen core entities, in two parts.

The first part is identity and trust: an Identifier is a node of the graph, a Cluster groups identifiers joined by proof, and a Claim holds its entries and evidence. The second part is commerce: one Order table serves the order book and the Marché, and a Conversation always concerns a product or an order.`,
  html: String.raw`
    <header class="mast"><span><b class="n">Q12</b>Appendix · Design</span><span class="brand">TrustLink<b>TN</b></span></header>
    <h2 class="head">The <em>data model</em>?</h2>
    <button type="button" class="back" data-go="qa">All questions</button>
    <div class="kpis" data-build="1">
      <div class="kpi"><span class="v" data-count="140">140</span><span class="l">tables, 36 of them lookup tables</span></div>
      <div class="kpi"><span class="v" data-count="63">63</span><span class="l">migration files, each with a working downgrade (head 0065)</span></div>
      <div class="kpi"><span class="v" data-count="17">17</span><span class="l">core entities in the global class diagram</span></div>
    </div>
    <div class="umls fill" data-build="2">
      <figure class="figure"><img src="../../../report/uml/out/c2-class-trust.png" alt="Global class diagram, part one: OwnershipPeriod, StoreDetails, User, Profile, Claim, Identifier with its edges, ClaimEntry, Evidence, Cluster and TrustScore."><figcaption>Identity, stores, claims and trust · report, Figure 2.4</figcaption></figure>
      <figure class="figure"><img src="../../../report/uml/out/c2-class-commerce.png" alt="Global class diagram, part two: catalog, orders, conversations and communities around User, Profile, Identifier and Claim."><figcaption>Catalog, orders, messaging and communities · report, Figure 2.5</figcaption></figure>
    </div>
    <p class="src"><span>Source: report, Chapter 2 · Global class diagram (Figures 2.4 and 2.5)</span><span>Lookup tables instead of enums: a value is added without a migration</span></p>
  `,
});
