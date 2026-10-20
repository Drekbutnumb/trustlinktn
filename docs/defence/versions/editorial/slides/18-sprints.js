(() => {
  const F = window.Fig;
  const sprints = [
    ["S1", "Accounts, identity, store verification", 1, 4],
    ["S2", "Claims, evidence, moderation", 5, 8],
    ["S3", "Public disputes, Vérifier, trust levels", 9, 11],
    ["S4", "AI assistance, moderation support", 12, 14],
    ["S5", "Marché, orders, messages", 15, 18],
    ["S6", "Communities, phone app, onboarding", 19, 22],
  ];
  const x0 = 620;
  const x1 = 1696;
  const wk = (x1 - x0) / 22;
  const y0 = 54;
  const rh = 56;
  const grid = [...Array(23)].map((_, i) => F.line(x0 + i * wk, 30, x0 + i * wk, y0 + 6 * rh - 10, "grid")).join("");
  const weeks = [...Array(22)].map((_, i) => F.text(x0 + (i + 0.5) * wk, y0 + 6 * rh + 24, String(i + 1), "tick", { "text-anchor": "middle" })).join("");
  const rows = sprints.map((s, i) => {
    const y = y0 + i * rh;
    const bx = x0 + (s[2] - 1) * wk;
    const bw = (s[3] - s[2] + 1) * wk;
    return `
      <g data-build="${i + 1}">
        ${F.text(0, y + 8, s[0], "k red")}
        ${F.text(60, y + 8, s[1], "lab")}
        <rect class="s1 gx" data-build="${i + 1}" x="${F.r(bx)}" y="${y - 16}" width="${F.r(bw)}" height="32" rx="3"/>
        ${bx + bw + 110 <= x1 ? F.text(bx + bw + 12, y + 8, `w ${s[2]}–${s[3]}`, "tick") : F.text(bx - 12, y + 8, `w ${s[2]}–${s[3]}`, "tick", { "text-anchor": "end" })}
      </g>`;
  }).join("");

  Deck.slide({
    id: "sprints",
    class: "s-sprints",
    title: "Method",
    part: "How it was built",
    time: 45,
    notes: `I worked with Scrum, in six sprints over twenty-two weeks, one module per sprint, each a vertical slice from the database to the screen.

Sprint one: accounts, identity and store verification. Sprint two: claims, evidence and moderation. Sprint three: public disputes, Vérifier and the trust levels. Sprint four: AI assistance and moderation support. Sprint five: the Marché, orders and messages. Sprint six: communities, the phone app and onboarding.

Every sprint started by settling the open questions and writing the contract, then the services with their tests, thin routes, and the screens compared with their drawings. A story was done only when its migration upgraded and downgraded, the tests exited with code zero, each rule had its guarantee test, both themes and Arabic worked, and the demo data showed it.`,
    html: String.raw`
      <header class="mast"><span><b class="n">18</b>Method</span><span class="brand">TrustLink<b>TN</b></span></header>
      <h2 class="head">Scrum: six sprints over <em>22 weeks</em>.</h2>
      <div class="fig fill">
        <svg viewBox="0 0 1696 420" role="img" aria-label="Gantt chart of the six sprints: weeks 1 to 4, 5 to 8, 9 to 11, 12 to 14, 15 to 18 and 19 to 22.">
          ${grid}
          ${F.text(x0, 20, "Weeks", "k")}
          ${rows}
          ${weeks}
        </svg>
      </div>
      <div data-build="7">
        <p class="cap" style="margin-bottom:12px">Definition of done, for every story</p>
        <ul class="chips"><li>the migration upgrades and downgrades</li><li>tests exit with code 0</li><li>one guarantee test per rule</li><li>both themes and Arabic</li><li>the demo data shows it</li></ul>
      </div>
      <p class="src"><span>Source: report, Table 2.3 · Sprint planning; Figure 2.3 · The six sprints over 22 weeks</span><span>One developer · one module per sprint</span></p>
    `,
  });
})();
