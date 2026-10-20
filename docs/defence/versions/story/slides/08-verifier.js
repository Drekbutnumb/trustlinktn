Deck.slide({
  id: "verifier",
  class: "s-scene",
  title: "Vérifier: paste a link",
  part: "Act II · The check",
  time: 55,
  notes: `This is Vérifier, the check before paying. Anyone can paste a store link, with no account and no sign-in. The screen shows what the report looks like for a store with a history: BestDeals, an invented TikTok store of the demo.

At the top, the tier: Corroborés, with the rule behind it, at least two independent buyers with different evidence, reviewed by a moderator. Then the timeline: first seen in April 2026, a first reviewed report in September, a name change in October from bestdeals.demo to bestdeals.tn.demo. The old handle gives the same report. Then the counts: three reports reviewed, none under review, zero answers from the store out of three, none settled. And for each reviewed report, only its type and its month. Never who filed it, never the evidence.

On the phone, the same facts open with a short summary, En bref: three reviewed reports, owner not verified, answered zero out of three, four photos seen on other stores. Amira decides. The page never says what the store is; it says what happened.`,
  html: String.raw`
    <header class="sc-head">
      <div>
        <p class="eyebrow"><span class="idx">Act II</span>Vérifier<span class="chip">Amira</span></p>
        <h2>Paste a link. Facts, never a verdict.</h2>
        <p class="vo" data-build="3">No account, no sign-in. The page says what was reviewed, when, and whether the store answered.</p>
      </div>
      <ul class="list">
        <li data-build="1"><b>The tier describes the evidence,</b> with its rule written under it.</li>
        <li data-build="2"><b>A renamed page</b> gives the same report: the history follows the store.</li>
        <li data-build="3"><b>Counts, types and months.</b> Never who filed, never their evidence.</li>
      </ul>
    </header>
    <div class="sc-stage">
      <figure class="figure sc-web" data-build="1">
        <img src="../../../report/figures/screens/c4-check-store.png" data-dark="../../../report/figures/screens/c4-check-store-dark.png" alt="The store report in Vérifier for the demo store BestDeals: the tier Corroborés with its rule, a timeline from April to October 2026 with the handle change, four counts and three reviewed reports with their type and month.">
        <figcaption>Website · Vérifier › the demo store BestDeals (TikTok) · demo data</figcaption>
      </figure>
      <div class="phone sc-phone" data-build="2">
        <img src="../../../report/figures/screens/c4-check-store-app.png" data-dark="../../../report/figures/screens/c4-check-store-app-dark.png" alt="The same store check in the Android app: the summary En bref, the tier Corroborés, the timeline and the button Déposer une réclamation.">
        <span class="chip">Phone app · En bref</span>
      </div>
    </div>
  `,
});
