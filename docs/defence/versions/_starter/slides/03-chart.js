(() => {
  const plan = [
    ["Problem", 3],
    ["Solution", 4],
    ["Inside the platform", 7],
    ["How it was built", 3],
    ["Results", 3],
  ];
  const total = plan.reduce((a, [, m]) => a + m, 0);
  const left = 120;
  const top = 40;
  const width = 1200;
  const height = 400;
  const max = 8;
  const slot = width / plan.length;
  const bars = plan.map(([label, m], i) => {
    const h = (m / max) * height;
    const x = left + i * slot + slot * 0.18;
    const y = top + height - h;
    const w = slot * 0.64;
    return String.raw`
      <g data-build="${i + 1}">
        <rect class="${m === 7 ? "accent" : "s2"}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" rx="6"/>
        <text class="val" x="${(x + w / 2).toFixed(1)}" y="${(y - 14).toFixed(1)}" text-anchor="middle">${m} min</text>
        <text class="lab" x="${(x + w / 2).toFixed(1)}" y="${top + height + 42}" text-anchor="middle">${label}</text>
      </g>`;
  }).join("");
  const grid = [0, 2, 4, 6, 8].map((m) => {
    const y = top + height - (m / max) * height;
    return String.raw`<line class="grid" x1="${left}" y1="${y}" x2="${left + width}" y2="${y}"/><text x="${left - 18}" y="${y + 8}" text-anchor="end">${m}</text>`;
  }).join("");

  Deck.slide({
    id: "plan",
    class: "s-chart",
    title: "The plan of the talk",
    part: "Plan",
    time: 30,
    notes: `A chart drawn in SVG, inside the slide file: no library, no network. Each bar is a build step, so the bars appear one by one. The accent bar is the longest part, inside the platform.

Twenty minutes in five parts, then questions.`,
    html: String.raw`
      <p class="eyebrow"><span class="idx">03</span>The plan</p>
      <h2>Twenty minutes in five parts.</h2>
      <figure class="chart fill">
        <svg viewBox="0 0 1400 520" role="img" aria-label="Minutes per part: Problem 3, Solution 4, Inside the platform 7, How it was built 3, Results 3.">
          ${grid}
          <line class="axis" x1="${left}" y1="${top + height}" x2="${left + width}" y2="${top + height}"/>
          ${bars}
        </svg>
      </figure>
      <p class="foot"><span>${total} minutes of talk, then questions</span><span>bars appear one by one with data-build</span></p>
    `,
  });
})();
