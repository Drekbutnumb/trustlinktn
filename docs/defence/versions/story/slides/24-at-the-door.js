Deck.slide({
  id: "door",
  class: "s-scene s-door",
  title: "The phone at the door",
  part: "Act VIII · At the door",
  time: 50,
  notes: `Payment is cash at the door, and the signal there is often weak. So the Android app keeps a copy of Amira's own things: her orders, each store's public facts, her checks and Mes litiges. It shows that copy only when the network has dropped, with the date of the copy, and every action switched off until the network is back.

On the left, her order, Confirmée, with the band Hors ligne, données du 20 octobre à 4 h 55: one leather bag from Chic Store, 102 dinars to give the courier, expected on Wednesday the 21st. In the middle, a page that has no copy, Messages, says plainly that the connection failed, with a retry button. On the right, Mes preuves, her private proof locker: the confirmation, the receipt, the link and the date of a purchase made elsewhere, and the unboxing video, Filmer le déballage, ready for a dispute without sending them again.

The copy lives in app-private storage. It is deleted at sign-out, on an account switch, or with one switch. It never keeps a store's view of a buyer, phone lookups, evidence or staff screens. The app is built with Expo on the same API and the same rules, in French, Arabic from right to left, and English.`,
  html: String.raw`
    <header class="sc-head">
      <div>
        <p class="eyebrow"><span class="idx">Act VIII</span>The phone app<span class="chip">Amira</span></p>
        <h2>Offline, the phone keeps her own copy.</h2>
      </div>
    </header>
    <div class="sc-stage">
      <div class="left">
        <p class="vo" data-build="1">Her orders, each store's public facts, her checks and Mes litiges, from the last copy, shown only when the network dropped.</p>
        <p class="band" data-build="1">Hors ligne · données du 20/10 à 04:55</p>
        <ul class="list">
          <li data-build="2"><b>Actions off</b> until the network is back; the date of the copy is shown.</li>
          <li data-build="3"><b>Never kept:</b> a store's view of a buyer, phone lookups, evidence, staff screens.</li>
          <li data-build="3"><b>Deleted</b> at sign-out, on an account switch, or with one switch.</li>
          <li data-build="4"><b>Android app · Expo SDK 57</b> · the same API and rules · French, Arabic, English.</li>
        </ul>
      </div>
      <div class="phones">
        <figure data-build="1"><figcaption>Commande · hors ligne</figcaption><div class="phone"><img src="../../../report/figures/screens/c5-app-offline-order.png" data-dark="../../../report/figures/screens/c5-app-offline-order-dark.png" alt="An order in the Android app while offline: the band Hors ligne données du 20/10 à 04:55, the state Confirmée, a leather bag from Chic Store, 102 DT to give the courier, expected Wednesday 21 October."></div></figure>
        <figure data-build="2"><figcaption>Messages · no copy kept</figcaption><div class="phone"><img src="../../../report/figures/screens/c5-app-offline-failure.png" data-dark="../../../report/figures/screens/c5-app-offline-failure-dark.png" alt="The Messages page of the Android app without network: Une erreur est survenue, connexion impossible, with the button Réessayer."></div></figure>
        <figure data-build="3"><figcaption>Mes preuves · the proof locker</figcaption><div class="phone"><img src="../../../report/figures/screens/c5-app-proofs.png" data-dark="../../../report/figures/screens/c5-app-proofs-dark.png" alt="Mes preuves in the Android app: a purchase made elsewhere with its conversation and listing kept as evidence, the buttons Ajouter des fichiers and Filmer le déballage, and the link to open a dispute with these proofs."></div></figure>
      </div>
    </div>
  `,
});
