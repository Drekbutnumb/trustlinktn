Deck.slide({
  id: "sprint6",
  title: "Sprint 6: communities, the phone application, onboarding",
  part: "6 · Contributions",
  time: 40,
  notes: `Sprint six. Communities let members ask before buying, but they never name or accuse anyone. Here a member writes a Derja label word about a page: the word is highlighted while typing, the post is refused, and the box offers to file a claim with that text instead, where it becomes a claim with evidence and a right of reply. Phone numbers are refused the same way, in any form. An AI flag never hides anything; a moderator decides.

The Android application is built with Expo and React Native on the same API and the same rules; the script that copies the words, the tokens and the pure helpers from the website keeps the two clients in agreement. It carries the Marché with the total to hand to the courier, the proof locker "Mes preuves" with the unboxing recorder whose times come from the server, and Arabic laid out from right to left. At the door, with a weak signal, it keeps an offline copy of the buyer's own orders, checks and disputes, read only when the network has dropped, dated, with the actions off; private screens block screenshots.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>§ 6</b>Contributions · Sprint 6</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>Communities never name people; the phone application carries the same rules, offline at the door.</h2>
    <div class="cols-2-3 fill">
      <div class="stack">
        <figure class="fig cover" style="flex:0 0 330px" data-build="1">
          <div class="img"><img src="../../../report/figures/screens/c5-composer.png" data-dark="../../../report/figures/screens/c5-composer-dark.png" alt="The community writing box refusing a post whose title puts a Derja label word on the page electro.bizerte.demo: the word is named, and the line offers to file a claim with this text instead."></div>
          <figcaption><b>Fig. 16</b> · A post refused for a label word, with the claim path offered instead. <span class="r">Report, Fig. 5.15</span></figcaption>
        </figure>
        <ul class="facts tight" data-build="2">
          <li>Numbers in any form and <b>label words</b> refused, with “déposez une réclamation” instead.</li>
          <li>Three member reports hide a post until a moderator decides; <b>an AI flag hides nothing</b>.</li>
          <li>Expo SDK 57, Android first; <b>38 of 61</b> word namespaces synced from the website.</li>
          <li>Offline copy of her own orders, checks and disputes, read only when the network dropped; <b>FLAG_SECURE</b> on private screens.</li>
        </ul>
      </div>
      <div class="phones" data-build="3">
        <div class="phone"><img src="../../../report/figures/screens/c5-app-market.png" data-dark="../../../report/figures/screens/c5-app-market-dark.png" alt="The Marché in the Android application: the search box, the sorts Nouveautés, the categories, and product cards with the price and the total to give the courier."></div>
        <div class="phone"><img src="../../../report/figures/screens/c5-app-proofs.png" data-dark="../../../report/figures/screens/c5-app-proofs-dark.png" alt="Mes preuves in the Android application: a purchase outside the platform with two files, the buttons Ajouter des fichiers and Filmer le déballage, and the link to open a dispute with these proofs."></div>
        <div class="phone"><img src="../../../report/figures/screens/c5-app-ar-orders.png" data-dark="../../../report/figures/screens/c5-app-ar-orders-dark.png" alt="The orders page of the Android application in Arabic, laid out from right to left, with order references and amounts kept in reading order."></div>
        <p class="cap"><b>Fig. 17a</b> · Marché, with the total for the courier</p>
        <p class="cap"><b>Fig. 17b</b> · Mes preuves, “Filmer le déballage”</p>
        <p class="cap"><b>Fig. 17c</b> · Arabic, right to left <span class="r">Report, Fig. 5.18</span></p>
      </div>
    </div>
    <footer class="foot"><span class="cite">[45] React Native · [46] Expo · [84] Expo Router · [85] [86] FLAG_SECURE · [88] [89] bidi text · [90] reduced motion</span><span class="ref">Report, §5.2, Fig. 5.12–5.19</span></footer>
  `,
});
