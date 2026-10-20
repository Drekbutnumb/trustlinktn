Deck.slide({
  id: "claim",
  class: "s-scene",
  title: "The claim window",
  part: "Act III · The claim",
  time: 55,
  notes: `This is the claim window, the real one, with a demo claim about Chic Store. A claim is free-form: who, what happened in her own words, in Derja, French or Arabic, a title, the date, the amount, and the evidence. The type is optional; it is classified later by the AI or a moderator.

Three things to notice. First, the evidence: at least one photo or a screenshot; a PDF or a video alone is not enough. Second, the public card on the right is shown before sending: the store's name, Acheteur for the buyer, the title and the text, where the phone number she typed, 55 123 456, is already masked. Third, the line at the bottom: a moderator will check the masking first, and her original files stay private: seen by her, by the store once a moderator has approved the claim, and by staff.

On the phone, the same window in four steps; step four is Avant d'envoyer, with the same public card and who will see what.`,
  html: String.raw`
    <header class="sc-head">
      <div>
        <p class="eyebrow"><span class="idx">Act III</span>Déposer une réclamation<span class="chip">Amira</span></p>
        <h2>A story, a photo, and the words that will be masked.</h2>
        <p class="vo" data-build="3">The public card is shown before sending. A phone number in her text is already hidden.</p>
      </div>
      <ul class="list">
        <li data-build="1"><b>At least one photo or screenshot.</b> A PDF or a video alone is not enough.</li>
        <li data-build="2"><b>Free-form:</b> a title, a text, the evidence; the type is classified later.</li>
        <li data-build="3"><b>Originals stay private:</b> her, the store once a moderator approved, and staff.</li>
      </ul>
    </header>
    <div class="sc-stage">
      <figure class="figure sc-web" data-build="1">
        <img src="../../../report/figures/screens/c3-claim-window.png" data-dark="../../../report/figures/screens/c3-claim-window-dark.png" alt="The claim window for a demo claim about Chic Store: the store link, the story in French with the number 55 123 456, the title Payé 71 DT par D17 colis jamais reçu, the date and the amount, and on the right the public preview card with the number masked and the checklist 7 sur 8.">
        <figcaption>Website · Déposer une réclamation › demo claim about Chic Store: 71 DT paid by D17, parcel never received</figcaption>
      </figure>
      <div class="phone sc-phone" data-build="2">
        <img src="../../../report/figures/screens/c3-claim-window-app.png" data-dark="../../../report/figures/screens/c3-claim-window-app-dark.png" alt="Step 4 of 4 of the claim window in the Android app, Avant d'envoyer, with the public card and the masked number.">
        <span class="chip">Phone app · step 4 of 4</span>
      </div>
    </div>
  `,
});
