(() => {
  const F = window.Fig;
  const ax = 220;
  const aw = 830;
  const pa = F.scale(0, 3, ax, ax + aw);
  const pb = F.scale(0, 700000, ax, ax + aw);
  const A = `
    <g data-build="1">
      ${F.text(0, 24, "First-load JavaScript per route · MB", "k")}
      ${[0, 1, 2, 3].map((v) => `${F.line(pa(v), 44, pa(v), 196, "grid")}${F.text(pa(v), 222, String(v), "tick", { "text-anchor": "middle" })}`).join("")}
      ${F.line(ax, 196, ax + aw, 196, "axis")}
      ${F.text(0, 84, "Before · 68 routes", "lab")}
      ${F.text(0, 142, "After · 70 routes", "lab")}
    </g>
    <g data-build="2">
      <rect class="s1 gx" data-build="2" x="${F.r(pa(2.49))}" y="62" width="${F.r(pa(2.98) - pa(2.49))}" height="30" rx="3"/>
      ${F.text(pa(2.49) - 14, 84, "2.49 – 2.98 MB", "val", { "text-anchor": "end" })}
    </g>
    <g data-build="3">
      <rect class="accent gx" data-build="3" x="${F.r(pa(0.79))}" y="120" width="${F.r(pa(1.29) - pa(0.79))}" height="30" rx="3"/>
      ${F.text(pa(0.79) - 14, 142, "0.79 – 1.29 MB", "val red", { "text-anchor": "end" })}
      ${F.line(pa(1.3633), 44, pa(1.3633), 196, "dash")}
      ${F.text(pa(1.3633) + 10, 186, "budget 1.3 MiB", "tick")}
    </g>`;
  const B = `
    <g data-build="1">
      ${F.text(0, 284, "HTML of the French ordering page · bytes", "k")}
      ${[0, 200000, 400000, 600000].map((v) => `${F.line(pb(v), 304, pb(v), 456, "grid")}${F.text(pb(v), 482, F.fmt(v), "tick", { "text-anchor": "middle" })}`).join("")}
      ${F.line(ax, 456, ax + aw, 456, "axis")}
      ${F.text(0, 344, "Before", "lab")}
      ${F.text(0, 402, "After", "lab")}
    </g>
    <g data-build="4">
      <rect class="s1 gx" data-build="4" x="${ax}" y="322" width="${F.r(pb(622448) - ax)}" height="30" rx="3"/>
      ${F.text(pb(622448) + 14, 344, "622,448", "val")}
    </g>
    <g data-build="5">
      <rect class="accent gx" data-build="5" x="${ax}" y="380" width="${F.r(pb(40057) - ax)}" height="30" rx="3"/>
      ${F.text(pb(40057) + 14, 402, "40,057", "val red")}
      ${F.line(pb(262144), 304, pb(262144), 456, "dash")}
      ${F.text(pb(262144) + 10, 446, "budget 256 KiB", "tick")}
    </g>`;

  Deck.slide({
    id: "weight",
    class: "s-weight",
    title: "Page weight",
    part: "How it was built",
    time: 35,
    notes: `A measurement changed the website. All sixty-eight routes used to load one JavaScript chunk of one million seven hundred sixteen thousand bytes, holding the French, Arabic and English words, because the last-resort error page imported the three catalogs. First-load JavaScript weighed two and a half to three megabytes per route.

Now each route names the word namespaces it reads, in one line, and a test reports any missing line. On the build of 20 October, the seventy routes load point seventy-nine to one point twenty-nine megabytes of JavaScript first, and the HTML of the French ordering page weighs forty thousand bytes instead of six hundred twenty-two thousand.

A budget script fails the check when a route passes one point three mebibytes of first-load JavaScript, or the HTML of the landing or ordering page two hundred fifty-six kibibytes.`,
    html: String.raw`
      <header class="mast"><span><b class="n">22</b>Page weight</span><span class="brand">TrustLink<b>TN</b></span></header>
      <h2 class="head">Each page loads <em>only the words it uses</em>.</h2>
      <div class="g fill">
        <div class="c4 hero">
          <span class="v sm" data-count="40057">40,057</span>
          <span class="l">bytes: the HTML of the French ordering page, instead of 622,448</span>
          <span class="s" data-build="2">Before: one chunk of 1,716,542 bytes held the words of three languages and was loaded by all 68 routes.</span>
          <span class="s" data-build="3">After: each route names the namespaces it reads, in one line; a test reports any missing line.</span>
        </div>
        <div class="fig c8">
          <svg viewBox="0 0 1118 490" role="img" aria-label="First-load JavaScript per route fell from 2.49 to 2.98 MB to 0.79 to 1.29 MB, under a budget of 1.3 MiB; the HTML of the French ordering page fell from 622,448 to 40,057 bytes, under a budget of 256 KiB.">
            ${A}
            ${B}
          </svg>
        </div>
      </div>
      <p class="src"><span>Source: report, Chapter 2 · Page weight (build of 20 October 2026)</span><span>Budgets fail the check when passed</span></p>
    `,
  });
})();
