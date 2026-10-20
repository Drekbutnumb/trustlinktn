(() => {
  const F = window.Fig;
  const strip = [...Array(27)].map((_, i) => `<rect class="${i < 9 ? "s1" : "accent"} pop" data-build="2" data-build-delay="${500 + i * 28}" x="${i * 25}" y="4" width="20" height="36" rx="2"/>`).join("");
  const rows = [
    ["target_in_evidence", "another store in the files", 9, 9],
    ["amount_in_evidence", "the amount about doubled", 9, 9],
    ["evidence_not_reused", "another reporter's file, or a resized copy", 18, 18],
    ["no_edit_signs", "an edit, the editor in the EXIF", 9, 27],
    ["screenshot_signs", "an edit, in the pixels", 0, 27],
  ];
  const y0 = 112;
  const rh = 62;
  const tx = 520;
  const tw = 330;
  const bars = rows.map((r, i) => {
    const y = y0 + i * rh;
    const weak = r[2] < r[3];
    return `
      ${F.line(0, y + 30, 974, y + 30, "grid")}
      ${F.text(0, y - 9, r[0], "lab b")}
      ${F.text(0, y + 23, r[1], "tick")}
      ${F.rect(tx, y - 15, tw, 22, "s5", { rx: 2 })}
      ${r[2] > 0 ? `<rect class="${weak ? "accent" : "s1"} gx" data-build="${i + 3}" x="${tx}" y="${y - 15}" width="${F.r((r[2] / r[3]) * tw)}" height="22" rx="2"/>` : ""}
      ${F.text(tx + tw + 16, y + 4, `${r[2]}/${r[3]}`, weak ? "val red" : "val", { "data-build": i + 3 })}
      ${F.text(974, y + 4, "0", "val", { "text-anchor": "end", "data-build": i + 3 })}`;
  }).join("");
  const header = `
    ${F.text(0, 36, "Check · built to see", "k")}
    ${F.text(tx, 24, "Caught, of the cases", "k")}
    ${F.text(tx, 48, "built with that problem", "k")}
    ${F.text(974, 24, "False", "k", { "text-anchor": "end" })}
    ${F.text(974, 48, "alarms", "k", { "text-anchor": "end" })}`;

  Deck.slide({
    id: "benchmark",
    class: "s-bench",
    title: "The evidence benchmark",
    part: "Inside the platform",
    time: 60,
    notes: `I measured the checks with a benchmark of seventy-two cases: eight kinds of claim, the chat in Derja written in Arabizi, in French and in Arabic script, and three invented stores. Each case runs through the real code with no AI key. The screenshots are drawn, not real.

The store, amount and reuse checks caught every problem they were built for, with no false alarm. The edits are the weak point: the EXIF check caught the nine edits whose editor wrote its name in the file, and the sign inside the picture saw none of the twenty-seven edits at today's factor.

So the fast-track precision is thirty-three percent: all nine genuine claims reached Revue finale, and so did eighteen forged ones, every edit saved without metadata. Revue finale weighs zero, and a moderator confirms or pulls back each one. Eighteen more forged cases went public as Non vérifié, and twenty-seven stayed private.

The first run of this benchmark found two real problems, now fixed: the reuse check flagged forty-four of forty-five clean cases, and a failed amount or edit check did not stop the fast-track.`,
    html: String.raw`
      <header class="mast"><span><b class="n">14</b>Measured</span><span class="brand">TrustLink<b>TN</b></span></header>
      <h2 class="head">Seventy-two drawn cases through <em>the real code</em>.</h2>
      <div class="g fill">
        <div class="c5 stack sm">
          <div class="hero">
            <span class="v red" data-build="1" data-count="33">33%</span>
            <span class="l" data-build="1">fast-track precision</span>
            <span class="s" data-build="1">9 genuine of the 27 cases fast-tracked to Revue finale</span>
          </div>
          <div class="fig" data-build="2">
            <svg viewBox="0 0 686 44" role="img" aria-label="27 fast-tracked cases: 9 genuine and 18 forged.">${strip}</svg>
          </div>
          <p class="cap" data-build="2"><b>9 genuine</b> · <b class="red">18 forged</b>: every edit saved without metadata</p>
          <p class="note sm" data-build="2">Of the 63 forged cases: 18 reached Revue finale, 18 went public as Non vérifié, 27 stayed private for a moderator.</p>
        </div>
        <div class="fig c7">
          <svg viewBox="0 0 974 430" role="img" aria-label="What each check caught: target in evidence 9 of 9, amount in evidence 9 of 9, evidence not reused 18 of 18, no edit signs 9 of 27, screenshot signs 0 of 27; no false alarm on any check.">
            ${header}
            ${bars}
          </svg>
        </div>
      </div>
      <p class="src"><span>Source: report, Table 4.9 · Evidence benchmark results; docs/ai-benchmark.md, 20 October 2026</span><span>8 kinds × 3 chat languages × 3 invented stores · no AI key</span></p>
    `,
  });
})();
