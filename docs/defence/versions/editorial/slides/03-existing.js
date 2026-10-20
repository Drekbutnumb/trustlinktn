(() => {
  const F = window.Fig;
  const cols = [
    ["Facebook", "warning groups"],
    ["Platform", "reporting tools"],
    ["Review sites", ["Trustpilot,", "ScamAdviser"]],
    ["Sellers'", "shared lists"],
    ["TrustLinkTN", ""],
  ];
  const rows = [
    ["Evidence for every report", "N N N N Y"],
    ["Counted only after a person's review", "P P P N Y"],
    ["Right of reply with evidence", "P N P N Y"],
    ["Facts shown, never labels", "N - N N Y"],
    ["Private people never exposed", "N Y Y N Y"],
    ["Sellers on all four platforms", "Y P N N Y"],
    ["Check by phone number", "P N N Y Y"],
    ["One record across platforms", "N N N N Y"],
    ["Buyer check before shipping", "N N N Y Y"],
    ["Delivery companies covered", "P N P N Y"],
    ["Derja and Arabizi evidence read", "N N N N Y"],
  ];
  const x0 = 540;
  const cw = 220;
  const y0 = 112;
  const rh = 42;
  const mark = (v, cx, cy, tl) => {
    if (v === "Y") return F.circle(cx, cy, 11, tl ? "accent" : "s1");
    if (v === "P") return `${F.circle(cx, cy, 11, "ring")}<path class="half" d="M${cx} ${cy - 11} A 11 11 0 0 1 ${cx} ${cy + 11} Z"/>`;
    if (v === "N") return F.circle(cx, cy, 11, "ring soft");
    return F.line(cx - 8, cy, cx + 8, cy, "wire soft");
  };
  const header = cols.map((c, i) => {
    const cx = x0 + i * cw + cw / 2;
    const tl = i === 4;
    const sub = Array.isArray(c[1]) ? c[1] : c[1] ? [c[1]] : [];
    return `${F.text(cx, 36, c[0], tl ? "disp" : "lab b", { "text-anchor": "middle" })}${sub.map((s, k) => F.text(cx, 68 + k * 28, s, "tick", { "text-anchor": "middle" })).join("")}`;
  }).join("");
  const labels = rows.map((r, j) => F.text(0, y0 + j * rh + 8, r[0], "lab")).join("");
  const lines = rows.map((r, j) => F.line(0, y0 + j * rh + 24, 1640, y0 + j * rh + 24, "grid")).join("");
  const columns = cols.map((c, i) => {
    const cx = x0 + i * cw + cw / 2;
    const marks = rows.map((r, j) => mark(r[1].split(" ")[i], cx, y0 + j * rh, i === 4)).join("");
    return `<g data-build="${i + 1}">${marks}</g>`;
  }).join("");
  const band = F.rect(x0 + 4 * cw, 2, cw, y0 + rows.length * rh + 8, "none", { stroke: "var(--red)", "stroke-width": 2, rx: 12 });
  const legendY = 600;
  const legend = `
    <g data-build="6">
      ${F.circle(10, legendY - 7, 11, "s1")}${F.text(34, legendY, "Yes", "tick")}
      ${F.circle(120, legendY - 7, 11, "ring")}<path class="half" d="M120 ${legendY - 18} A 11 11 0 0 1 120 ${legendY + 4} Z"/>${F.text(144, legendY, "Partial: in some groups, platforms or sites", "tick")}
      ${F.circle(720, legendY - 7, 11, "ring soft")}${F.text(744, legendY, "No", "tick")}
      ${F.line(830, legendY - 7, 846, legendY - 7, "wire soft")}${F.text(862, legendY, "n/a: nothing is published", "tick")}
    </g>`;

  Deck.slide({
    id: "existing",
    class: "s-existing",
    title: "Existing practices",
    part: "The problem",
    time: 50,
    notes: `Today people use four kinds of tools: Facebook warning groups, the reporting tools of the platforms, review sites such as Trustpilot and ScamAdviser, and the lists of numbers that sellers share.

I compared them on the eleven criteria of the report. Read the first row: none of the four requires evidence for every report. Read the eighth: none keeps one record across platforms. And the last: nothing reads a screenshot written in Derja or Arabizi.

The tools that protect private people publish nothing about informal sellers; the tools that publish expose private people, without proof. TrustLinkTN was designed to meet all eleven criteria together.`,
    html: String.raw`
      <header class="mast"><span><b class="n">03</b>Existing practices</span><span class="brand">TrustLink<b>TN</b></span></header>
      <h2 class="head"><em>0 of 4</em> existing means ask for evidence on every report.</h2>
      <div class="fig fill">
        <svg viewBox="0 0 1696 620" role="img" aria-label="Eleven criteria against four existing means and TrustLinkTN: the existing means answer each criterion with no, partial or yes; TrustLinkTN answers yes to all eleven.">
          ${band}
          ${header}
          ${lines}
          ${labels}
          ${columns}
          ${legend}
        </svg>
      </div>
      <p class="src"><span>Source: report, Table 1.2 · Comparison of the existing solutions</span><span>11 criteria · 4 existing means</span></p>
    `,
  });
})();
