Deck.slide({
  id: "demo",
  title: "Live demonstration",
  part: "Demo",
  time: 60,
  notes: `Now the live demonstration. Everything runs on this laptop with the demo data: invented stores and people, and the fictional delivery company ColisExpress. These buttons open the real pages in a new tab, and I come back to this slide when I finish.

I will check a store in Vérifier without an account, file a claim with a photo as the buyer Amira, review it as a moderator, with the box that confirms the target in the evidence and the masks checked before anything is public, then show the Marché and the store dashboard Ma boutique, and the phone application.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>Demo</b>Live demonstration</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>The real system, on this laptop, with invented stores and people.</h2>
    <div class="cols-2 fill">
      <div class="stack">
        <ol class="ol plan" data-build="1">
          <li><b>Vérifier</b>, without an account: a store by its link, the tier and its rule, the timeline with a rename.</li>
          <li><b>File a claim</b> as the buyer Amira: a story, a photo, the masks proposed, the public card.</li>
          <li><b>Review it as a moderator</b>: the checks that cite what they read, the box “La cible signalée apparaît dans les preuves”, the masked copy.</li>
          <li><b>The Marché and Ma boutique</b>: an order paid at delivery, its steps on both sides; the phone application.</li>
        </ol>
        <div class="links" data-build="2">
          <a href="http://127.0.0.1:3000/check" target="_blank" rel="noopener"><b>Vérifier</b><span>127.0.0.1:3000/check</span></a>
          <a href="http://127.0.0.1:3000/disputes/new" target="_blank" rel="noopener"><b>File a claim</b><span>127.0.0.1:3000/disputes/new</span></a>
          <a href="http://127.0.0.1:3000/moderation" target="_blank" rel="noopener"><b>Moderation</b><span>127.0.0.1:3000/moderation</span></a>
          <a href="http://127.0.0.1:3000/market" target="_blank" rel="noopener"><b>Marché</b><span>127.0.0.1:3000/market</span></a>
          <a href="http://127.0.0.1:3000/dashboard" target="_blank" rel="noopener"><b>Ma boutique</b><span>127.0.0.1:3000/dashboard</span></a>
          <a href="http://localhost:8081/" target="_blank" rel="noopener"><b>Phone app preview</b><span>localhost:8081</span></a>
        </div>
      </div>
      <figure class="fig" style="grid-template-rows:auto auto;align-content:start" data-build="3">
        <div class="img" style="aspect-ratio:2880/1800"><img src="../../../report/figures/screens/c1-landing.png" data-dark="../../../report/figures/screens/c1-landing-dark.png" alt="The landing page of TrustLinkTN: Vérifiez avant de payer, Vérifiez avant d'expédier, the scan box with a store link, and the scan console that lists verified reports, linked identity, reused photos, answers and resolutions."></div>
        <figcaption><b>Fig. 19</b> · The landing page: “Vérifiez avant de payer. Vérifiez avant d'expédier.” The demo data uses invented stores and people. <span class="r">Report, Fig. 1.1</span></figcaption>
      </figure>
    </div>
    <footer class="foot"><span class="cite">Website 127.0.0.1:3000 · API 127.0.0.1:8000/docs · app preview localhost:8081</span><span class="ref">docs/demo-script.md</span></footer>
  `,
});
