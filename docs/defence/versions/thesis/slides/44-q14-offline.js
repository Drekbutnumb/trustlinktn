Deck.slide({
  id: "q14",
  title: "Q14 · A phone without network",
  part: "Appendix",
  time: 0,
  notes: `Payment at delivery puts the buyer in front of the courier, often with a weak signal, at the moment she needs the total and the facts of the store. The application keeps an offline copy of her own lists: her orders, each order she opened with the public facts of its store, her recent checks, and her disputes with their counts. The copy is read only when the network has dropped: a server error, a 404 or a 401 still shows its own state, so an old copy never hides a real answer. A screen read from the copy shows the band "Hors ligne, données du", with the time of the saved answer, and turns its actions off. Some screens are never kept, because their rules need the server: a store's view of a buyer, whose every display must stay logged, phone lookups, evidence files, staff screens. The copy is deleted at sign-out, on an account switch, and with one switch in the settings. A screen with no copy shows the failure and "Réessayer" instead of an empty list.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>Q14</b>Appendix · Engineering</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>At the door, the phone reads her own lists from the last copy, dated, with the actions off.</h2>
    <div class="cols-3-2 fill">
      <dl class="kv wide" data-build="1">
        <div><dt>What is kept</dt><dd>Her orders (the tab Toutes), each order she opened with its store's public facts, her recent checks, Mes litiges with its counts; at most 30 orders, 30 store facts, 20 reports.</dd></div>
        <div><dt>When it is read</dt><dd>Only when the network dropped (status 0); a 503, a 404 or a 401 still shows its own state, so an old copy never hides a real answer.</dd></div>
        <div><dt>Never kept</dt><dd>A store's view of a buyer (each display must stay logged), phone lookups, evidence files, claim details, staff screens, anything of another account.</dd></div>
        <div><dt>Deleted</dt><dd>At sign-out, on an account switch, and with the switch “Copie hors ligne sur ce téléphone” in Paramètres › Confidentialité.</dd></div>
        <div><dt>No copy</dt><dd>The screen says what failed and offers <b>Réessayer</b>: never an empty list. 94 app screens pass the four failure ways.</dd></div>
      </dl>
      <figure class="fig" data-build="2">
        <div class="img" style="border:0;background:none"><div class="phone" style="aspect-ratio:750/1120"><img src="../../../report/figures/screens/c5-app-offline-order.png" data-dark="../../../report/figures/screens/c5-app-offline-order-dark.png" alt="An order of the demo buyer read from the offline copy in the Android application: the band Hors ligne, données du 20/10 à 04:55, Les actions reviennent avec le réseau, the order confirmed by Chic Store, the expected arrival and the total to give the courier."></div></div>
        <figcaption><b>Fig. 21</b> · An order read from the offline copy: the band gives the time of the saved answer; the total for the courier stays readable. <span class="r">Report, Fig. 5.19</span></figcaption>
      </figure>
    </div>
    <footer class="foot"><span class="cite">mobile/src/lib/offline · expo-file-system · Report, §5.2 Offline Copy and Failure States</span><span class="back" data-go="qa">All questions</span></footer>
  `,
});
