Deck.slide({
  id: "public-dispute",
  class: "s-scene",
  title: "A public dispute",
  part: "Act IV · In public",
  time: 55,
  notes: `Here is a real public page of the demo, a dispute against the invented store Mode Sfax, a Facebook page: Taille différente de la commande, a dress ordered in L and received in M.

First, the band at the top: the state describes the evidence, here Vérifié par un modérateur, with the date of the decision. It is never a label on the store. Second, the buyer is only Acheteur. Her name, the numbers and the address in her story are masked, and the photos, P1 and P2, are copies whose masking a moderator confirmed. The originals stay private. Third, the store answers in the same thread, turn by turn, with its own proof, and the outcome comes after.

Disputes against stores and delivery companies are public threads like this one; a feed lists them. Claims about people, buyers and phone numbers stay private: lookup only, never listed.`,
  html: String.raw`
    <header class="sc-head">
      <div>
        <p class="eyebrow"><span class="idx">Act IV</span>A public dispute<span class="chip">Amira</span></p>
        <h2>Facts about the store. The people stay private.</h2>
        <p class="vo" data-build="3">The buyer is only "Acheteur". The photos are copies whose masking a moderator confirmed.</p>
      </div>
      <ul class="list">
        <li data-build="1"><b>The state describes the evidence:</b> Non vérifié, Revue finale, Vérifié par un modérateur.</li>
        <li data-build="2"><b>Names, numbers, addresses and faces</b> are hidden; originals never appear here.</li>
        <li data-build="3"><b>The store answers in the same thread,</b> turn by turn, before any outcome.</li>
      </ul>
    </header>
    <div class="sc-stage">
      <figure class="figure sc-web" data-build="1">
        <img src="../../../report/figures/screens/c4-public-dispute.png" data-dark="../../../report/figures/screens/c4-public-dispute-dark.png" alt="The public dispute TL-2026-0626 against the demo store Mode Sfax: the state Vérifié par un modérateur, the buyer shown as Acheteur, a story in Derja with two masked words, and two evidence thumbnails marked masqué.">
        <figcaption>Website · public dispute TL-2026-0626 › the demo store Mode Sfax (Facebook) · Vérifié par un modérateur</figcaption>
      </figure>
      <div class="phone sc-phone" data-build="2">
        <img src="../../../report/figures/screens/c4-public-dispute-app.png" data-dark="../../../report/figures/screens/c4-public-dispute-app-dark.png" alt="The same public dispute in the Android app: Acheteur, the masked story, the masked evidence and the line Vérifiée par un modérateur.">
        <span class="chip">Phone app · public view</span>
      </div>
    </div>
  `,
});
