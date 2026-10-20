Deck.slide({
  id: "screens",
  class: "s-screens",
  title: "The store check",
  part: "The product",
  time: 60,
  notes: `This is the real page, light or dark with the theme of the deck. A buyer looks up a store and sees its facts: a timeline (first seen in April 2026, first reviewed report, first public dispute, a name change in October), four counts (3 reports reviewed, 0 under review, 0 of 3 answered by the store, 0 settled), and each report with its state "Vérifié par un modérateur".

On the phone, the same facts open with a short summary "En bref": 3 reviewed reports, owner not verified, answered 0 of 3, 4 photos seen on other stores. The buyer decides; the page never says "scammer".`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">04</span>A real screen</p>
    <h2>A store check shows facts, never a label.</h2>
    <div class="cols-2 shots fill">
      <figure class="figure" data-build="1">
        <img src="../../../report/figures/screens/c4-check-store.png" data-dark="../../../report/figures/screens/c4-check-store-dark.png" alt="The store check page: the rule for a corroborated store, a timeline from April to October 2026, four counts of reports, and three reports each marked Vérifié par un modérateur.">
        <figcaption>Website · Vérifier › a store: timeline, counts, reviewed reports</figcaption>
      </figure>
      <div class="rows">
        <div class="phone" data-build="2">
          <img src="../../../report/figures/screens/c4-check-store-app.png" data-dark="../../../report/figures/screens/c4-check-store-app-dark.png" alt="The same store check in the phone app: a short summary En bref, the rule, the timeline, and the button Déposer une réclamation.">
        </div>
        <p class="caption" data-build="3"><b>Same facts on the phone.</b> "En bref" sums them up: 3 reviewed reports, owner not verified, 0 of 3 answered, 4 photos seen on other stores.</p>
      </div>
    </div>
  `,
});
