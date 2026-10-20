Deck.slide({
  id: "sprint3verifier",
  title: "Sprint 3: Vérifier, before paying and before shipping",
  part: "6 · Contributions",
  time: 45,
  notes: `This is "Vérifier", the check before paying. Anyone pastes a store link, without an account. The link is parsed into a platform and an account key, hashed with the same keyed HMAC as every identifier, and the claims are counted on the whole identity cluster, so the store's former handle and the numbers it uses give the same report. Here the TikTok store BestDeals of the demo: the tier "Corroborés" with its rule, the timeline with the handle change, and for each reviewed claim only its type and its month; never who filed, never the evidence. For a page that is not verified, the report says when its name looks like a verified store it is not linked to.

On the other side, a store verified for at least seven days enters a buyer's full number and gets the buyer report: reviewed claims filed by stores only, month and not day, the number of different stores, a watermark code, and the lookup is logged, so a screenshot leaked into a group can be traced back to the account.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>§ 6</b>Contributions · Sprint 3</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>Vérifier gives counts, types and months; never who filed, never the evidence.</h2>
    <div class="cols-3-2 fill">
      <figure class="fig cover" data-build="1">
        <div class="img"><img src="../../../report/figures/screens/c4-check-store.png" data-dark="../../../report/figures/screens/c4-check-store-dark.png" alt="The report of the demo TikTok store BestDeals in Vérifier: the tier Corroborés with its rule, a timeline from April to October 2026 with the handle change from @bestdeals.demo to @bestdeals.tn.demo, four counts (3 reviewed reports, 0 under review, 0 of 3 answered, 0 settled) and the reviewed reports with their type and month."></div>
        <figcaption><b>Fig. 10</b> · A store report, no account needed: the tier and its rule, the timeline with the rename, the counts, each reviewed claim as a type and a month. <span class="r">Report, Fig. 4.7</span></figcaption>
      </figure>
      <div class="stack">
        <figure class="fig cover grow" data-build="2">
          <div class="img"><img src="../../../report/figures/screens/c4-buyer-report.png" data-dark="../../../report/figures/screens/c4-buyer-report-dark.png" alt="The private buyer report of a verified store: Rapport privé filigrané, the tier Plusieurs signalements, 2 reviewed reports from 2 different stores, the month of the last one, 0 finished orders, two rows Colis refusé ou acheteur injoignable with Sans réponse, and the watermark code."></div>
          <figcaption><b>Fig. 11</b> · The buyer report of a verified store: watermarked, logged, months only. <span class="r">Report, Fig. 4.9</span></figcaption>
        </figure>
        <ul class="facts tight" data-build="3">
          <li>A rename changes nothing: the claims are counted on the <b>identity cluster</b>.</li>
          <li>A look-alike page: <b>“Cette page n'est pas reliée à @chic.store.demo (Vérifiée)”</b>.</li>
          <li>Photo facts: a photo seen on another store, by pHash and CLIP (0.97).</li>
        </ul>
      </div>
    </div>
    <footer class="foot"><span class="cite">[66] ImageHash · [71] CLIP · [32] pgvector</span><span class="ref">Report, §4.1, Tables 4.2–4.3, Fig. 4.2–4.3</span></footer>
  `,
});
