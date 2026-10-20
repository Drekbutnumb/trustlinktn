(() => {
  const F = window.Fig;
  const rows = [
    ["Search, all results", 795, 141],
    ["Deadlines of a store owner", 374, 24],
    ["À vous, store owner", 96, 34],
    ["Public store page, signed out", 115, 80],
    ["Orders board of a store", 42, 36],
    ["Community feed of one subject", 390, 365],
  ];
  const px = F.scale(0, 800, 450, 1200);
  const y0 = 96;
  const rh = 64;
  const ticks = [0, 200, 400, 600, 800].map((v) => `${F.line(px(v), 58, px(v), y0 + rows.length * rh - 20, "grid")}${F.text(px(v), y0 + rows.length * rh + 6, String(v), "tick", { "text-anchor": "middle" })}`).join("");
  const body = rows.map((r, i) => {
    const y = y0 + i * rh;
    return `
      ${F.text(0, y + 8, r[0], "lab")}
      <g data-build="${i + 2}">
        <line class="wire soft draw" pathLength="1" x1="${F.r(px(r[1]))}" y1="${y}" x2="${F.r(px(r[2]))}" y2="${y}"/>
        ${F.circle(px(r[2]), y, 11, "dot red pop", { "data-build": i + 2, "data-build-delay": 700 })}
        ${F.circle(px(r[1]), y, 11, "dot hollow pop", { "data-build": i + 2 })}
        ${F.text(px(r[1]) + 20, y + 8, String(r[1]), "tick")}
        ${F.text(px(r[2]) - 20, y + 8, String(r[2]), "val red", { "text-anchor": "end" })}
      </g>`;
  }).join("");
  const legend = `
    <g data-build="1">
      ${F.text(450, 22, "Response time at the 95th percentile,", "k")}
      ${F.text(450, 46, "21 runs each · ms", "k")}
      ${F.circle(1000, 22, 11, "dot hollow")}${F.text(1022, 30, "before", "tick")}
      ${F.circle(1130, 22, 11, "dot red")}${F.text(1152, 30, "after", "tick")}
    </g>`;

  Deck.slide({
    id: "scale",
    class: "s-scale",
    title: "The scale test",
    part: "How it was built",
    time: 45,
    notes: `The demo runs on one laptop, but the system was tested at scale. A generator copies the demonstration world fifty times into its own database: one thousand five hundred users, seven hundred stores, sixty thousand orders, twenty thousand claims, fifty thousand posts and fifty thousand comments.

The query budget test then calls twenty-five routes twenty-one times each and runs EXPLAIN ANALYZE on their statements. It found sixteen sequential scans over big tables; after migration 0064 and batched reads, four remain, costing eight to twenty-two milliseconds.

The chart shows the routes that changed most. Search went from seven hundred ninety-five to one hundred forty-one milliseconds at the ninety-fifth percentile; the deadlines of a store owner from three hundred seventy-four to twenty-four. At the size of the demonstration, every probed route answers in one hundred twenty-seven milliseconds or less.`,
    html: String.raw`
      <header class="mast"><span><b class="n">21</b>Scale</span><span class="brand">TrustLink<b>TN</b></span></header>
      <h2 class="head">Fifty times the demo data, <em>before and after</em> the indexes.</h2>
      <div class="g fill">
        <div class="c3 hero">
          <span class="v md" data-count="50">50×</span>
          <span class="l">the demonstration world, in its own database</span>
          <span class="s">1,500 users · 700 stores · 60,000 orders · 20,000 claims · 50,000 posts · 50,000 comments</span>
          <span class="s" data-build="7">EXPLAIN on 25 routes: 16 sequential scans over big tables found, 4 remain.</span>
        </div>
        <div class="fig c9">
          <svg viewBox="0 0 1263 520" role="img" aria-label="Response time at the 95th percentile before and after the indexes: search 795 to 141 ms, deadlines of a store owner 374 to 24, À vous 96 to 34, public store page 115 to 80, orders board 42 to 36, community feed of one subject 390 to 365.">
            ${ticks}
            ${legend}
            ${body}
          </svg>
        </div>
      </div>
      <p class="src"><span>Source: report, Table 2.5 · p95 response times at 50× the demo data</span><span>Migration 0064 · batched reads: deadlines 78 → 12 statements, À vous 91 → 25</span></p>
    `,
  });
})();
