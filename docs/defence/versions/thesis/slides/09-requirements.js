Deck.slide({
  id: "requirements",
  title: "Requirements: actors, use cases, qualities",
  part: "5 · Design",
  time: 40,
  notes: `Section five, the requirements and the global design. Six primary actors: the visitor, the buyer, the store owner, the delivery company representative, the moderator and the administrator; a buyer inherits the visitor, a store owner the buyer, and a store account keeps a buyer's rights until its store is verified. Three external systems: the AI providers, the messaging gateway and the social platforms, each behind an interface with a fallback.

The twenty-three functional requirements are the twenty-three use cases of the global diagram; here is the trust part. And nine non-functional requirements, each tied to a mechanism of the code rather than a convention: for example, security and privacy rest on the keyed hash and the ciphertext of every phone number, and fairness on database triggers that keep entries immutable.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>§ 5</b>Requirements and global design</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>Six actors, three external systems, 23 use cases and nine qualities, each tied to a mechanism.</h2>
    <div class="cols-3-2 fill">
      <figure class="fig uml" data-build="1">
        <div class="img"><img src="../../../report/uml/out/c2-usecase-trust.png" alt="Global use case diagram, trust and reporting: the visitor looks up a store or a delivery company, reads public disputes and asks the assistant; the buyer files a claim, checks a phone number, keeps proofs of a purchase, answers a claim and verifies store ownership; the store owner checks a buyer before shipping; File a claim includes Analyze the evidence, linked to the AI providers; the messaging gateway and the social platforms are secondary actors."></div>
        <figcaption><b>Fig. 3</b> · Global use case diagram, trust and reporting. The commerce, community and moderation part is a second figure. <span class="r">Report, Fig. 2.1</span></figcaption>
      </figure>
      <div class="stack">
        <dl class="kv" data-build="2">
          <div><dt>Actors</dt><dd>Visitor · Buyer · Store owner · Delivery company representative · Moderator · Administrator</dd></div>
          <div><dt>External</dt><dd>AI providers · messaging gateway · social platforms, each behind an interface with a fallback</dd></div>
          <div><dt>Functional</dt><dd><b>23 use cases</b>, from <i>Look up a store</i> to <i>Configure the platform and the AI</i></dd></div>
          <div><dt>Qualities</dt><dd>Security and privacy · fairness and neutrality · reliability · performance · maintainability · observability · internationalization · accessibility (WCAG 2.1) · portability</dd></div>
        </dl>
      </div>
    </div>
    <footer class="foot"><span class="cite">[20] UML specification · [19] WCAG 2.1</span><span class="ref">Report, §2.1–2.2, Table 2.1</span></footer>
  `,
});
