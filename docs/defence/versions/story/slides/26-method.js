(() => {
  const sprints = [
    ["S1", "Accounts, identity, store verification", 1, 4],
    ["S2", "Claims, evidence, moderation", 5, 8],
    ["S3", "Public disputes, Vérifier, trust tiers", 9, 11],
    ["S4", "AI assistance, moderation support", 12, 14],
    ["S5", "Marché, orders, messages", 15, 18],
    ["S6", "Communities, phone app, onboarding", 19, 22],
  ];
  const left = 560;
  const width = 1136;
  const week = width / 22;
  const rowH = 46;
  const top = 40;
  const grid = [1, 5, 9, 13, 17, 21].map((w) => {
    const x = left + (w - 1) * week;
    return String.raw`<line class="gx" x1="${x.toFixed(1)}" y1="${top - 10}" x2="${x.toFixed(1)}" y2="${top + sprints.length * rowH}"/><text class="gw" x="${x.toFixed(1)}" y="${top - 18}">w${w}</text>`;
  }).join("");
  const rows = sprints.map(([s, label, a, b], i) => {
    const y = top + i * rowH;
    const x = left + (a - 1) * week;
    const w = (b - a + 1) * week;
    return String.raw`<g data-build="1"><text class="gl" x="0" y="${y + 30}"><tspan class="gs">${s}</tspan>  ${label}</text><rect class="gb${i % 2 ? " alt" : ""}" x="${x.toFixed(1)}" y="${y + 8}" width="${(w - 6).toFixed(1)}" height="30" rx="6"/></g>`;
  }).join("");

  Deck.slide({
    id: "method",
    class: "s-method",
    title: "Method: Scrum",
    part: "Epilogue · Behind the story",
    time: 45,
    notes: `How it was built. I worked with Scrum, in six sprints over twenty-two weeks, one module per sprint, each a vertical slice from the database to the screen: accounts and identity first, then claims and moderation, public disputes and Vérifier, the AI assistance, the Marché with orders and messages, and finally the communities and the phone app.

The product backlog is ordered with MoSCoW; Must marks what the validated proposal or a hard rule requires. Every sprint started by settling the open questions and writing a contract, then the services with their tests, thin routes, and screens compared with their drawings, reviewed in both themes and in Arabic.

A story was done only when its migration upgraded and downgraded, the tests exited with code zero, each rule had its guarantee test, both themes and Arabic worked, and the demo data showed it.`,
    html: String.raw`
      <p class="eyebrow"><span class="idx">Epilogue</span>Method</p>
      <h2>Scrum: six sprints over 22 weeks.</h2>
      <figure class="chart gantt" style="height:330px">
        <svg viewBox="0 0 1696 330" role="img" aria-label="Gantt chart: Sprint 1 weeks 1 to 4, Sprint 2 weeks 5 to 8, Sprint 3 weeks 9 to 11, Sprint 4 weeks 12 to 14, Sprint 5 weeks 15 to 18, Sprint 6 weeks 19 to 22.">
          ${grid}
          ${rows}
        </svg>
      </figure>
      <div class="mrow fill">
        <article class="card flat mp" data-build="2">
          <p class="k">Product backlog</p>
          <p class="lead">User stories ordered with MoSCoW.</p>
          <ul class="list">
            <li><b>Must:</b> what the validated proposal or a hard rule requires.</li>
            <li><b>Should:</b> daily use and the demonstration: Marché, messages, communities.</li>
            <li><b>Could:</b> comfort that can move to a later sprint.</li>
          </ul>
        </article>
        <article class="card flat mp" data-build="2">
          <p class="k">Every sprint</p>
          <ol class="list num"><li>Settle the questions</li><li>Write the contract</li><li>Services and tests</li><li>Thin routes</li><li>Screens checked against the drawings</li><li>Review in both themes and Arabic</li></ol>
        </article>
        <article class="card flat mp" data-build="3">
          <p class="k">Definition of done</p>
          <ul class="list check"><li>The migration upgrades and downgrades</li><li>Tests exit with code 0</li><li>One guarantee test per rule</li><li>Both themes and Arabic work</li><li>The demo data shows it</li></ul>
        </article>
      </div>
    `,
  });
})();
