Deck.slide({
  id: "datamodel",
  title: "Global class diagram: 17 core entities",
  part: "5 · Design",
  time: 35,
  notes: `The data model counts one hundred forty tables, thirty-six of them lookup tables that replace database enumerations, so that an administrator adds a claim type or a governorate without a migration; sixty-three Alembic migrations, each with a working downgrade. The global class diagram keeps the seventeen core entities; this is the trust part.

An Identifier is a node of the identity graph, a phone number, a store page, a payment handle or a delivery company, stored as a keyed digest and a ciphertext. Its edges carry a reason, and a Cluster groups the identifiers joined by active edges, so that a claim against a chat number also counts for the store page it belongs to. An OwnershipPeriod ties a user to a store for a time, and phone_since marks when a user proved her number, so that a claim filed before that date does not make her its respondent.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>§ 5</b>Requirements and global design</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>140 tables, 36 lookup tables, 63 migrations; the class diagram keeps the 17 core entities.</h2>
    <div class="cols-3-2 fill">
      <figure class="fig uml" data-build="1">
        <div class="img"><img src="../../../report/uml/out/c2-class-trust.png" alt="Global class diagram, identity, stores, claims and trust: OwnershipPeriod, StoreDetails, User with phone_since, Profile, Claim with case number, direction, status, visibility, outcome and filed_ip_hash, Identifier with value_hmac, value_encrypted and hmac_key_version and its edges, ClaimEntry, Evidence with sha256, phash and strength level, Cluster and TrustScore with side, score, tier and score_version."></div>
        <figcaption><b>Fig. 5</b> · Global class diagram, part one: identity, stores, claims and trust. Part two holds the catalog, orders, messaging and communities. <span class="r">Report, Fig. 2.4–2.5</span></figcaption>
      </figure>
      <div class="stack">
        <div class="stats" style="border-top:0;padding-top:0" data-build="2">
          <div class="stat"><span class="num sm">140</span><span class="lab">tables, 36 lookup tables</span></div>
          <div class="stat"><span class="num sm">63</span><span class="lab">migrations, each with a downgrade</span></div>
        </div>
        <ul class="facts" data-build="3">
          <li><b>Identifier</b>: a node of the graph, kept as <b>value_hmac</b> for exact lookup and <b>value_encrypted</b> with its key version.</li>
          <li><b>Cluster</b>: identifiers joined by proof edges; a claim on a chat number counts for the store page.</li>
          <li><b>phone_since</b>: a claim filed before a user proved her number does not make her its respondent.</li>
          <li><b>TrustScore</b>: one row per cluster and side; only its tier leaves the staff pages.</li>
        </ul>
      </div>
    </div>
    <footer class="foot"><span class="cite">[29] SQLAlchemy · [30] Alembic · [31] PostgreSQL 18 · [32] pgvector</span><span class="ref">Report, §2.4</span></footer>
  `,
});
