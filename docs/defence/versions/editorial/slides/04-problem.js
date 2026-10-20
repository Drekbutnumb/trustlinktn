(() => {
  const F = window.Fig;
  const side = (x, t, build) => `
    <g data-build="${build}">
      ${F.rect(x, 0, 300, 100, "box", { rx: 12 })}
      ${F.text(x + 150, 62, t, "disp", { "text-anchor": "middle" })}
    </g>`;
  const drop = (sx, tx, build, tag) => `
    <path data-build="${build}" class="wire hint draw" pathLength="1" d="M${sx} 100 C ${sx} 170, ${tx} 150, ${tx} 222"/>
    <g data-build="${build}" data-build-delay="500">
      ${F.circle(tx, 222, 5, "dot red")}
      ${F.text(tx, 252, tag, "k red", { "text-anchor": "middle" })}
    </g>`;
  const svg = `
    ${side(0, "Buyer", 1)}
    ${side(1396, "Store", 1)}
    <g data-build="1" data-build-delay="260">
      ${F.rect(598, 0, 500, 100, "box red", { rx: 12 })}
      ${F.text(848, 42, "One record", "disp", { "text-anchor": "middle" })}
      ${F.text(848, 74, "built from evidence", "tick", { "text-anchor": "middle" })}
    </g>
    <g data-build="1" data-build-delay="520">
      ${F.arrow(300, 50, 598, 50)}
      ${F.text(449, 86, "checks before paying", "tick", { "text-anchor": "middle" })}
      ${F.arrow(1396, 50, 1098, 50)}
      ${F.text(1247, 86, "checks before shipping", "tick", { "text-anchor": "middle" })}
    </g>
    ${drop(698, 283, 2, "01 Read")}
    ${drop(848, 848, 3, "02 Score")}
    ${drop(998, 1413, 4, "03 Protect")}`;

  Deck.slide({
    id: "problem",
    class: "s-problem",
    title: "Problem statement",
    part: "The problem",
    time: 45,
    notes: `So the problem is one question: how can each side get a reliable record of the other, built from the evidence people already hold, open to an answer, and without judging anyone?

It raises three technical questions. First, read: evidence written in Derja, Arabizi and French must be read without letting an AI decide in place of a person. Second, score: mass reports from linked accounts must not push a score up. Third, protect: phone numbers must be matched without being readable.

The rest of the talk answers these three questions.`,
    html: String.raw`
      <header class="mast"><span><b class="n">04</b>Problem statement</span><span class="brand">TrustLink<b>TN</b></span></header>
      <h2 class="q head">How can each side get a <em>reliable record</em> of the other, built from the evidence people already hold, open to an answer, and without judging anyone?</h2>
      <div class="fig fill fit">
        <svg viewBox="0 0 1696 260" role="img" aria-label="A buyer checks before paying and a store checks before shipping; both read one record built from evidence, and three questions follow from it: read, score and protect.">
          ${svg}
        </svg>
      </div>
      <div class="tq">
        <article data-build="2"><p class="k">Q1 · Read</p><h3>Derja, Arabizi, French</h3><p>Read the evidence people hold, without letting an AI decide in place of a person.</p></article>
        <article data-build="3"><p class="k">Q2 · Score</p><h3>Linked accounts</h3><p>A score that mass reports from linked accounts cannot push up.</p></article>
        <article data-build="4"><p class="k">Q3 · Protect</p><h3>Phone numbers</h3><p>Numbers that can be matched without being readable.</p></article>
      </div>
      <p class="src"><span>Source: report, Chapter 1 · Problem statement</span><span>Three technical questions</span></p>
    `,
  });
})();
