(() => {
  const F = window.Fig;
  const node = (x, y, w, h, k, title, lines, cls, build) => `
    <g data-build="${build}">
      ${F.rect(x, y, w, h, `box${cls ? " " + cls : ""}`, { rx: 12 })}
      ${F.text(x + 24, y + 38, k, `k${cls === "red" ? " red" : ""}`)}
      ${F.text(x + 24, y + 82, title, "disp")}
      ${lines.map((l, i) => F.text(x + 24, y + 118 + i * 30, l, "tick")).join("")}
    </g>`;
  const svg = `
    ${node(0, 150, 310, 190, "01 · Filed · private", "Claim filed", ["A story, its evidence,", "at least one photo."], "", 1)}
    <g data-build="2">${F.arrow(310, 245, 372, 245)}</g>
    ${node(372, 150, 330, 190, "02 · Automatic", "12 checks", ["5 required, 2 blocking", "checks@v3"], "", 2)}
    <path data-build="3" class="wire draw" pathLength="1" d="M702 230 C 740 230, 740 125, 772 125"/>
    ${node(776, 45, 400, 160, "03a · Public state", "Non vérifié", ["the required checks passed", "weight 0"], "", 3)}
    <path data-build="4" class="wire draw" pathLength="1" d="M702 260 C 740 260, 740 365, 772 365"/>
    ${node(776, 285, 400, 160, "03b · AI fast-track", "Revue finale", ["stricter conditions", "weight 0"], "", 4)}
    <path data-build="5" class="wire draw" pathLength="1" d="M1176 125 C 1215 125, 1215 230, 1250 230"/>
    <path data-build="5" class="wire draw" pathLength="1" d="M1176 365 C 1215 365, 1215 260, 1250 260"/>
    ${node(1254, 150, 442, 190, "04 · A moderator confirms", "Vérifié par un modérateur", ["the store appears in the evidence", "counts in the score"], "red", 5)}
    <g data-build="3">
      ${F.line(776, 470, 1254, 470, "wire soft")}
      ${F.line(776, 460, 776, 480, "wire soft")}
      ${F.text(776, 510, "weight 0 in the score", "k")}
    </g>
    <g data-build="5">
      ${F.line(1254, 460, 1254, 480, "wire red")}
      <line class="wire red gx" data-build="5" x1="1254" y1="470" x2="1696" y2="470"/>
      ${F.text(1696, 510, "counts in the score", "k red", { "text-anchor": "end" })}
    </g>
    <g data-build="6">
      ${F.line(0, 538, 1696, 538, "grid")}
      ${F.text(0, 562, "05 · Right of reply", "k red")}
      ${F.text(0, 598, "The store answers with proof: 3 turns, 10 days each.", "lab")}
      ${F.text(700, 562, "Outcome", "k")}
      ${F.text(700, 598, "A fact, never a verdict: “resolved: refunded”.", "lab")}
      ${F.text(1254, 562, "Appeal", "k")}
      ${F.text(1254, 598, "Once, within 7 days,", "lab")}
      ${F.text(1254, 632, "to another moderator.", "lab")}
    </g>`;

  Deck.slide({
    id: "life",
    class: "s-life",
    title: "The life of a claim",
    part: "The solution",
    time: 60,
    notes: `This is the life of a claim, and it branches, like the code.

A claim is filed privately, with at least one photo. Twelve automatic checks run. If the five required checks pass, the dispute goes public as Non vérifié, with weight zero. If the stricter fast-track conditions also hold, the AI publishes it as Revue finale, also with weight zero. A Non vérifié dispute never moves to Revue finale.

Both branches meet at the moderator, who must confirm that the store appears in the evidence. Only then does it become Vérifié par un modérateur and count in the score.

From publication, the store answers with proof, in up to three turns of ten days each. The outcome is a fact, and either side can appeal once, within seven days, to another moderator.`,
    html: String.raw`
      <header class="mast"><span><b class="n">07</b>The life of a claim</span><span class="brand">TrustLink<b>TN</b></span></header>
      <h2 class="head">From a photo to a fact: three public states, <em>one weight</em>.</h2>
      <div class="fig fill">
        <svg viewBox="0 0 1696 640" role="img" aria-label="A claim is filed privately with a photo, passes twelve automatic checks, is published as Non vérifié or fast-tracked to Revue finale, both with weight zero, and counts in the score only once a moderator has verified it; the store then answers in three turns of ten days, the outcome is a fact, and an appeal is possible once within seven days.">
          ${svg}
        </svg>
      </div>
      <p class="src"><span>Source: report, Figure 4.5 · Public states of a dispute; Chapter 3 · Turns and appeals</span><span>Weights: 0 · 0 · counts</span></p>
    `,
  });
})();
