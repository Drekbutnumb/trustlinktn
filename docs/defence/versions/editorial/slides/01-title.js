(() => {
  const F = window.Fig;
  const plats = ["Facebook", "Instagram", "TikTok", "Tayara"];
  const ys = [36, 124, 212, 300];
  const ends = [[276, 176], [273, 189], [273, 201], [276, 214]];
  const pills = plats.map((p, i) => `
    <g data-build="3" data-build-delay="${520 + i * 120}">
      ${F.rect(0, ys[i], 180, 56, "box", { rx: 28 })}
      ${F.text(90, ys[i] + 36, p, "lab", { "text-anchor": "middle" })}
    </g>
    <path data-build="3" data-build-delay="${620 + i * 120}" class="wire soft draw" pathLength="1" d="M180 ${ys[i] + 28} C 232 ${ys[i] + 28}, 230 ${ends[i][1]}, ${ends[i][0]} ${ends[i][1]}"/>`).join("");

  Deck.slide({
    id: "title",
    class: "s-title",
    title: "Title",
    part: "Opening",
    time: 40,
    notes: `Good morning. My name is Ghazi Slema. I present TrustLinkTN, my final-year project for the Bachelor's degree in Business Information Systems at Esprit School of Business, carried out at [Company] with my supervisors [Name] and [Name].

TrustLinkTN is a platform for online shopping in Tunisia. A buyer checks a store before paying; a store checks a buyer before shipping; both with evidence instead of rumours.

The figure on the right is the whole idea: evidence from four platforms becomes one record, read by both sides.`,
    html: String.raw`
      <header class="mast" data-build="1"><span><b class="n">01</b>Final-year project defence</span><span>Evidence-backed reporting for Tunisian online commerce</span></header>
      <div class="cover">
        <div>
          <h1 class="brand wordmark" data-build="1">TrustLink<b>TN</b></h1>
          <p class="tagline" data-build="2">Check before paying.<br><span>Check before shipping.</span></p>
        </div>
        <div class="fig">
          <svg viewBox="0 0 600 420" role="img" aria-label="Evidence from Facebook, Instagram, TikTok and Tayara flows into one record, read by a buyer before paying and by a store before shipping.">
            ${pills}
            <g data-build="3">
              ${F.circle(350, 195, 78, "ring red")}
              ${F.circle(338, 190, 22, "stroke")}
              ${F.circle(362, 190, 22, "stroke red")}
              ${F.text(350, 100, "One record", "k", { "text-anchor": "middle" })}
            </g>
            <path data-build="4" class="wire draw" pathLength="1" d="M428 184 C 436 184, 432 130, 440 130"/>
            <path data-build="4" class="wire draw" pathLength="1" d="M428 206 C 436 206, 432 260, 440 260"/>
            <g data-build="4" data-build-delay="700">
              ${F.rect(440, 80, 160, 100, "box", { rx: 10 })}
              ${F.text(520, 114, "Buyer", "disp", { "text-anchor": "middle" })}
              ${F.text(520, 144, "before", "tick", { "text-anchor": "middle" })}
              ${F.text(520, 170, "paying", "tick", { "text-anchor": "middle" })}
              ${F.rect(440, 210, 160, 100, "box", { rx: 10 })}
              ${F.text(520, 244, "Store", "disp", { "text-anchor": "middle" })}
              ${F.text(520, 274, "before", "tick", { "text-anchor": "middle" })}
              ${F.text(520, 300, "shipping", "tick", { "text-anchor": "middle" })}
            </g>
            ${F.text(0, 404, "Evidence on 4 platforms", "k")}
            ${F.text(600, 404, "Two checks", "k", { "text-anchor": "end" })}
          </svg>
        </div>
      </div>
      <dl class="meta" data-build="5">
        <div><dt>Presented by</dt><dd>Ghazi Slema</dd><dd class="sub">Bachelor's degree in Business Information Systems</dd></div>
        <div><dt>School</dt><dd>Esprit School of Business</dd><dd class="sub">Final-year project defence</dd></div>
        <div><dt>Host company</dt><dd><span class="ph">[Company]</span></dd><dd class="sub">Supervisors <span class="ph">[Name]</span> and <span class="ph">[Name]</span></dd></div>
        <div><dt>Academic year</dt><dd><span class="ph">[2026/2027]</span></dd></div>
      </dl>
    `,
  });
})();
