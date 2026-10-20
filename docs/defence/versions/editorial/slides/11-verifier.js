Deck.slide({
  id: "verifier",
  class: "s-verify",
  title: "Vérifier",
  part: "Inside the platform",
  time: 50,
  notes: `This is Vérifier, the check before paying. Anyone pastes a store link, without an account. The report shows the tier, here Corroborés, with the rule behind it: at least two independent buyers, with different evidence, reviewed by a moderator.

The timeline shows the rename, from bestdeals.demo to bestdeals.tn.demo, and the old handle gives the same report. Then the counts: three reviewed reports, zero under review, zero of three answered by the store, zero settled. For each report, only its type and its month: never who filed it, never the evidence.

On the other side, a store verified for at least seven days checks a buyer before shipping. It gets reviewed claims only, as a private report, watermarked with a code and logged, so a leaked screenshot can be traced back.`,
  html: String.raw`
    <header class="mast"><span><b class="n">11</b>Vérifier</span><span class="brand">TrustLink<b>TN</b></span></header>
    <h2 class="head">Check before paying. <em>Check before shipping.</em></h2>
    <div class="g fill">
      <figure class="figure c7" data-build="1">
        <img src="../../../report/figures/screens/c4-check-store.png" data-dark="../../../report/figures/screens/c4-check-store-dark.png" alt="The store report in Vérifier for the demo store BestDeals: the tier Corroborés with its rule, a timeline from April to October 2026 with the handle change, four counts (3 reviewed reports, 0 under review, 0 of 3 answered, 0 settled), and each report with its type and month only.">
        <figcaption>Website · Vérifier › a store, no account · demo store BestDeals</figcaption>
      </figure>
      <div class="c5 rows top">
        <ol class="facts tight">
          <li data-build="1"><span class="k">01</span><div><b>A store, by its link</b><p>The tier describes the evidence. A rename changes nothing.</p></div></li>
          <li data-build="2"><span class="k">02</span><div><b>Counts, types, months</b><p>Never who filed, never their evidence.</p></div></li>
          <li data-build="3"><span class="k">03</span><div><b>A buyer, by a verified store</b><p>Reviewed claims only, watermarked and logged.</p></div></li>
        </ol>
        <figure class="figure" data-build="3">
          <img src="../../../report/figures/screens/c4-buyer-report.png" data-dark="../../../report/figures/screens/c4-buyer-report-dark.png" alt="A private buyer report: the number partly hidden, the tag Rapport privé filigrané, two reviewed reports from two different stores, months only, and the watermark code.">
          <figcaption>Rapport acheteur · private, watermarked, logged</figcaption>
        </figure>
      </div>
    </div>
    <p class="src"><span>Source: report, Figure 4.7 · A store report; Figure 4.9 · The private buyer report</span><span>Demo data</span></p>
  `,
});
