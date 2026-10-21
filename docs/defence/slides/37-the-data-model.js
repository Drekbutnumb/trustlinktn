document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-q s-model" id="q12" data-label="The data model" data-part="5" data-time="0" data-appendix>
  <style>
    #q12 .msub{font-size:27px;line-height:1.3;color:var(--muted);margin-top:10px}
    #q12 .msub b{font-family:var(--fm);font-weight:500;color:var(--text);font-size:28px;letter-spacing:0}
    #q12 .msub b.hl{color:var(--red-text)}
  </style>
  <p class="eyebrow mono sr"><span class="idx">Q12</span>Appendix · Design</p>
  <h2 class="sr" data-vt="q12">The data model?</h2>
  <p class="msub b" data-step="1"><b class="hl" data-fx="count" data-to="140">140</b> tables, <b data-fx="count" data-to="36">36</b> of them lookup tables, from <b data-fx="count" data-to="63">63</b> migration files (head <b>0065</b>). The global class diagram keeps the <b data-fx="count" data-to="17">17</b> core entities.</p>
  <div class="umls sr">
    <figure class="umlcard"><img src="../report/uml/out/c2-class-trust.png" alt="Global class diagram, part one: OwnershipPeriod, StoreDetails, User, Profile, Claim, Identifier with its edges, ClaimEntry, Evidence, Cluster and TrustScore."><figcaption class="mono">Identity, stores, claims and trust</figcaption></figure>
    <figure class="umlcard"><img src="../report/uml/out/c2-class-commerce.png" alt="Global class diagram, part two: catalog, orders, conversations and communities around User, Profile, Identifier and Claim."><figcaption class="mono">Catalog, orders, messaging and communities</figcaption></figure>
  </div>
  <button type="button" class="backlink mono" data-go="qa"><svg class="li"><use href="#i-back"/></svg>All questions</button>
  <aside class="notes">The data model has one hundred forty tables, thirty-six of them lookup tables, created by sixty-three migration files, each with a working downgrade; the last one, 0065, only joins the heads of five parallel branches. The global class diagram keeps the seventeen core entities, in two parts. The first part is identity and trust: an Identifier is a node of the graph, a Cluster groups identifiers joined by proof, and a Claim holds its entries and evidence. The second part is commerce: one Order table serves the order book and the Marché, and a Conversation always concerns a product or an order.</aside>
</section>
`);
