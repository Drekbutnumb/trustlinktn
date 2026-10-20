Deck.slide({
  id: "title",
  class: "s-title",
  title: "Title",
  part: "Opening",
  time: 30,
  notes: `Good morning. My name is Ghazi Slema. I present TrustLinkTN, my final-year project for the Bachelor's degree in Business Information Systems at Esprit School of Business, carried out at [Company] with my supervisors [Name] and [Name].

TrustLinkTN is a platform for online shopping in Tunisia. A buyer checks a store before paying; a store checks a buyer before shipping; and whoever is reported answers with proof. I will tell it as a story, in eight short acts, with two invented people from our demo data: Amira, who buys, and Chic Store, which sells. On the right is the real landing page, and the same screen in the Android app.`,
  html: String.raw`
    <p class="eyebrow" data-build="1"><span class="idx">PFE</span>Final-year project defence · a story in eight acts</p>
    <h1 class="brand" data-build="1">TrustLink<b>TN</b></h1>
    <p class="tagline vo" data-build="2">Check before paying. Check before shipping.<span class="ar" dir="rtl">ثبّت قبل ما تحصل</span></p>
    <dl class="meta">
      <div data-build="3"><dt>Presented by</dt><dd>Ghazi Slema</dd><dd class="sub">Bachelor's degree in Business Information Systems</dd></div>
      <div data-build="3"><dt>School</dt><dd>Esprit School of Business</dd><dd class="sub">Final-year project defence</dd></div>
      <div data-build="3"><dt>Host company</dt><dd><span class="ph">[Company]</span></dd><dd class="sub">Supervisors <span class="ph">[Name]</span> and <span class="ph">[Name]</span></dd></div>
      <div data-build="3"><dt>Academic year</dt><dd><span class="ph">[2026/2027]</span></dd></div>
    </dl>
    <figure class="figure shot" data-build="2">
      <img src="../../../report/figures/screens/c1-landing.png" data-dark="../../../report/figures/screens/c1-landing-dark.png" alt="The landing page of TrustLinkTN: Vérifiez avant de payer, Vérifiez avant d'expédier, the scan box with a store link and the scan console.">
    </figure>
    <div class="phone hand" data-build="3">
      <img src="../../../report/figures/screens/c1-landing-app.png" data-dark="../../../report/figures/screens/c1-landing-app-dark.png" alt="The home of the Android app with the same Vérifier box and the public disputes feed.">
    </div>
  `,
});
