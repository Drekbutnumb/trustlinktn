Deck.slide({
  id: "buyer-check",
  class: "s-scene",
  title: "The check before shipping",
  part: "Act II · The check",
  time: 40,
  notes: `The mirror of the same act, for Chic Store. A store verified for at least seven days can check a buyer before shipping. It enters the full phone number, never a part of it, and gets a private buyer report.

The report holds reviewed claims only: how many, from how many different stores, the month of the last one, the type and the status. Here, two reviewed reports from two different stores, refused parcels, in October 2026, no answer from the buyer. Never the reporter's identity, never the evidence, never a dismissed claim. The report is watermarked with a code and every opening is logged, so a leaked screenshot can be traced back to the store that opened it.

Buyers are never listed, suggested or ranked. You can only look up a number you already know in full.`,
  html: String.raw`
    <header class="sc-head">
      <div>
        <p class="eyebrow"><span class="idx">Act II</span>The check before shipping<span class="chip">Chic Store</span></p>
        <h2>A verified store checks a full number.</h2>
        <p class="vo" data-build="3">Reviewed claims only, watermarked and logged. People are never listed, never ranked.</p>
      </div>
      <ul class="list">
        <li data-build="1"><b>Verified for 7 days</b> at least, and the whole number: no browsing.</li>
        <li data-build="2"><b>Count, stores, month, type, status.</b> Never the reporter, never the evidence.</li>
        <li data-build="3"><b>A watermark on every report</b> traces a leaked screenshot.</li>
      </ul>
    </header>
    <div class="sc-stage">
      <figure class="figure sc-web inset" data-build="1" style="width:1260px">
        <img src="../../../report/figures/screens/c4-buyer-report.png" data-dark="../../../report/figures/screens/c4-buyer-report-dark.png" alt="A private buyer report: the number +216 with its last digits only, the band Rapport privé filigrané, two reviewed reports from two different stores, refused parcels in October 2026, and the watermark code repeated across the page.">
        <figcaption>Website · Rapport acheteur, seen by a verified store · demo data</figcaption>
      </figure>
      <div class="phone sc-phone" data-build="2">
        <img src="../../../report/figures/screens/c4-buyer-report-app.png" data-dark="../../../report/figures/screens/c4-buyer-report-app-dark.png" alt="The same private buyer report in the Android app.">
        <span class="chip">Phone app · private</span>
      </div>
    </div>
  `,
});
