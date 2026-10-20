(() => {
  const F = window.Fig;
  const factors = ["2.5 (today)", "2.0", "1.8", "1.5"];
  const fwd = [0, 6, 9, 9];
  const x0 = 350;
  const cw = 148;
  const y0 = 70;
  const rh = 70;
  const head = factors.map((f, i) => F.text(x0 + i * cw + cw / 2, 30, f, i === 0 ? "val" : "tick", { "text-anchor": "middle" })).join("");
  const rows = [
    ["Editor named in the EXIF", [0, 0, 0, 0], 9],
    ["Saved again, no metadata", [0, 0, 0, 0], 9],
    ["Edited after a WhatsApp forward", fwd, 9],
    ["False alarms (45 clean)", [0, 0, 0, 0], 45],
  ].map((r, j) => {
    const y = y0 + j * rh;
    return `
      ${F.line(0, y + 22, 940, y + 22, "grid")}
      ${F.text(0, y + 4, r[0], "lab")}
      ${r[1].map((v, i) => {
        const cx = x0 + i * cw + cw / 2;
        const hot = v > 0;
        return `<g data-build="${i + 1}">${hot ? F.rect(cx - 56, y - 22, 112, 40, "accent", { rx: 6 }) : ""}${F.text(cx, y + 6, `${v}/${r[2]}`, hot ? "val onink" : "val", { "text-anchor": "middle", style: hot ? "fill:#fff" : "" })}</g>`;
      }).join("")}`;
  }).join("");

  Deck.slide({
    id: "q13",
    class: "s-q",
    title: "Q13 · The edit signs at other settings",
    part: "Appendix",
    time: 0,
    notes: `The sign inside the picture compares the error level of each text line with the median of its file: a line is odd when it is over the factor times the median. At today's factor of 2.5, it saw none of the twenty-seven edits. On the nine edits of a forwarded receipt, the repainted line is the most compressed-looking line of its file, at about 1.95 times the median: a factor of 2.0 would catch six of nine, and 1.8 all nine, with no false alarm on the forty-five clean cases. The eighteen edits of a receipt saved again at its own quality leave nothing the error level can see, at any factor.

I kept 2.5 on purpose: a factor tuned on the set that measures it would prove nothing, and drawn screenshots are cleaner than real ones. Lowering it waits for real anonymised screenshots. The fast-track rule was also run again on the same cases: without the blocking checks, thirty-six forged cases would be fast-tracked instead of eighteen.`,
    html: String.raw`
      <header class="mast"><span><b class="n">Q13</b>Appendix · Measured</span><span class="brand">TrustLink<b>TN</b></span></header>
      <h2 class="head">The edit signs, <em>at other settings</em>?</h2>
      <button type="button" class="back" data-go="qa">All questions</button>
      <div class="g fill">
        <div class="fig c7">
          <svg viewBox="0 0 940 360" role="img" aria-label="Edits caught by the sign 'line compressed differently' at factors 2.5, 2.0, 1.8 and 1.5: none for edits with the editor in the EXIF or saved without metadata; 0, 6, 9 and 9 of 9 for edits after a WhatsApp forward; no false alarm on the 45 clean cases at any factor.">
            ${F.text(0, 30, "forensics_ela_factor", "k")}
            ${head}
            ${rows}
          </svg>
        </div>
        <div class="c5 stack sm">
          <p class="note" data-build="1"><b>The default stays 2.5 on purpose.</b> A factor tuned on the set that measures it proves nothing, and drawn screenshots are cleaner than real ones.</p>
          <table class="tbl sm" data-build="2">
            <thead><tr><th>Fast-track rule, run again</th><th class="num">Genuine</th><th class="num">Forged</th></tr></thead>
            <tbody>
              <tr><th>Today's settings</th><td class="num">9</td><td class="num">18</td></tr>
              <tr><th>No blocking checks</th><td class="num">9</td><td class="num red">36</td></tr>
              <tr><th>Threshold 0.95, no blocking checks</th><td class="num">9</td><td class="num">18</td></tr>
            </tbody>
          </table>
        </div>
      </div>
      <p class="src"><span>Source: docs/ai-benchmark.md · the sign at other factors; report, Chapter 4</span><span>Nothing saved: the rules run again on the same error levels</span></p>
    `,
  });
})();
