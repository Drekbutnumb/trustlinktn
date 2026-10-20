(() => {
  const F = window.Fig;
  const groups = [["Must", 32, "accent"], ["Should", 30, "s1"], ["Could", 9, "s4"]];
  let n = 0;
  const squares = groups.map((g, gi) => [...Array(g[1])].map(() => {
    const i = n++;
    const col = i % 10;
    const row = Math.floor(i / 10);
    return `<rect class="${g[2]} pop" data-build="${gi + 1}" data-build-delay="${260 + i * 22}" x="${col * 66}" y="${row * 66}" width="56" height="56" rx="4"/>`;
  }).join("")).join("");
  const legend = `
    <g data-build="1">${F.rect(690, 20, 28, 28, "accent", { rx: 3 })}${F.text(734, 42, "32 Must", "disp")}${F.text(690, 78, "what the proposal", "tick")}${F.text(690, 104, "or a hard rule requires", "tick")}</g>
    <g data-build="2">${F.rect(690, 170, 28, 28, "s1", { rx: 3 })}${F.text(734, 192, "30 Should", "disp")}${F.text(690, 228, "what daily use and", "tick")}${F.text(690, 254, "the demonstration need", "tick")}</g>
    <g data-build="3">${F.rect(690, 320, 28, 28, "s4", { rx: 3 })}${F.text(734, 342, "9 Could", "disp")}${F.text(690, 378, "comfort that can move", "tick")}${F.text(690, 404, "to a later sprint", "tick")}</g>`;

  Deck.slide({
    id: "backlog",
    class: "s-backlog",
    title: "The backlog",
    part: "How it was built",
    time: 35,
    notes: `The product backlog holds seventy-one user stories, ordered with MoSCoW. Thirty-two are Must: what the validated proposal or a hard rule requires, such as evidence-mandatory reporting, the identity graph, the weighted score and data protection. Thirty are Should: what daily use and the demonstration need, mostly the Marché, the messages and the communities added during the design phase. Nine are Could: comfort that can move to a later sprint.

Seventeen of the seventy-one came from reviews and measurements of the running system near the end of the project, and were placed in the area they belong to. Online payment, parcel tracking with the carriers and buyer requests were agreed out of scope.`,
    html: String.raw`
      <header class="mast"><span><b class="n">19</b>The product backlog</span><span class="brand">TrustLink<b>TN</b></span></header>
      <h2 class="head">Seventy-one stories, ordered by <em>MoSCoW</em>.</h2>
      <div class="g fill">
        <div class="c5 hero">
          <span class="v" data-count="71">71</span>
          <span class="l">user stories in six areas, which became the six sprints</span>
          <span class="s" data-build="4">17 of them came from reviews and measurements of the running system near the end of the project.</span>
          <span class="s" data-build="4">Won't: online payment or escrow, parcel tracking with the carriers, buyer requests.</span>
        </div>
        <div class="fig c7">
          <svg viewBox="0 0 974 528" role="img" aria-label="Waffle of the 71 user stories: 32 Must, 30 Should, 9 Could.">
            ${squares}
            ${legend}
          </svg>
        </div>
      </div>
      <p class="src"><span>Source: report, Chapter 2 · Product backlog; Table 2.2</span><span>32 Must · 30 Should · 9 Could</span></p>
    `,
  });
})();
