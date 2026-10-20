Deck.slide({
  id: "reply",
  class: "s-scene",
  title: "The right of reply",
  part: "Act VI · The store answers",
  time: 45,
  notes: `Back to Chic Store. A buyer says she ordered a skirt in M and received S. The dispute was published after the automatic checks, as Non vérifié: no moderator has looked yet, so it does not count in the level. The store has nine days and twenty-three hours left to answer.

It answers in the same thread, in its own words: the skirt was prepared in M on the thirteenth of October, the photo of the parcel before shipping and the delivery note say M, and it asks the buyer for a photo of the label she received. The photo, colis.jpg, is attached. Until a moderator approves the claim, the store opens only the masked copies of the buyer's files; it can already answer.

Three turns of ten days for each side; an entry is public, masked, and never edited after publication. The outcome will be a fact, such as answered with contradicting evidence, with a written reason, and either side can appeal once.`,
  html: String.raw`
    <header class="sc-head">
      <div>
        <p class="eyebrow"><span class="idx">Act VI</span>The right of reply<span class="chip">Chic Store</span></p>
        <h2>An answer with proof, before a deadline.</h2>
        <p class="vo" data-build="3">A skirt ordered in M, received in S. Chic Store answers with the photo of the parcel before shipping.</p>
      </div>
      <ul class="list">
        <li data-build="1"><b>Non vérifié, 9 d 23 h left:</b> the dispute weighs 0 until a moderator confirms it.</li>
        <li data-build="2"><b>3 turns of 10 days each.</b> An entry is public, masked, never edited after publication.</li>
        <li data-build="3"><b>The outcome is a fact,</b> with a written reason; an appeal once, to another moderator.</li>
      </ul>
    </header>
    <div class="sc-stage">
      <figure class="figure sc-wide" data-build="1">
        <img src="../../../report/figures/screens/c3-dispute-answer.png" data-dark="../../../report/figures/screens/c3-dispute-answer-dark.png" alt="The store's reply box in the demo dispute Jupe commandée en M, reçue en S: the state Non vérifié with 9 days 23 hours left, the store's text about the parcel prepared in M, the attached file colis.jpg and the button Aperçu public.">
        <figcaption>Website · Chic Store answers in dispute "Jupe commandée en M, reçue en S" · Non vérifié · demo data</figcaption>
      </figure>
      <div class="phone sc-phone" data-build="2">
        <img src="../../../report/figures/screens/c3-dispute-answer-app.png" data-dark="../../../report/figures/screens/c3-dispute-answer-app-dark.png" alt="The same reply in the Android app: Répondre à la réclamation, the text, the parcel photo, and the buttons Prendre une photo, Ajouter une preuve and Aperçu public.">
        <span class="chip">Phone app · Répondre</span>
      </div>
    </div>
  `,
});
