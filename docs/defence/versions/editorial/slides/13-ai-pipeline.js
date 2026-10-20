(() => {
  const F = window.Fig;
  const checks = [
    ["target_in_evidence", 3.0, "Required"],
    ["required_evidence", 2.0, "Required"],
    ["evidence_not_reused", 2.0, "Required"],
    ["reporter_in_good_standing", 1.5, "Required"],
    ["facts_only_wording", 1.0, "Required"],
    ["dates_consistent", 1.0, ""],
    ["amount_in_evidence", 1.0, "Blocking"],
    ["no_edit_signs", 1.0, "Blocking"],
    ["type_confident", 1.0, ""],
    ["screenshot_signs", 1.0, ""],
    ["no_instruction_text", 1.0, ""],
    ["filed_after_being_reported", 0, "Fact only"],
  ];
  const y0 = 56;
  const rh = 35;
  const bx = 640;
  const unit = 290;
  const rows = checks.map((c, i) => {
    const y = y0 + i * rh;
    const cls = c[2] === "Required" ? "s1" : c[2] === "Blocking" ? "accent" : "s3";
    const build = c[2] === "Required" ? 2 : c[2] === "Blocking" ? 3 : 4;
    return `
      ${F.line(0, y + 12, 1696, y + 12, "grid")}
      ${F.text(0, y + 2, c[0], "lab")}
      ${F.text(440, y + 2, c[2] || "—", c[2] === "Blocking" ? "k red" : "k")}
      ${c[1] > 0 ? `<rect class="${cls} gx" data-build="${build}" x="${bx}" y="${y - 20}" width="${F.r(c[1] * unit)}" height="22" rx="2"/>` : ""}
      ${F.text(bx + c[1] * unit + 14, y + 2, c[1] > 0 ? c[1].toFixed(1) : "0 · a fact for the moderator", "val", { "data-build": build })}`;
  }).join("");
  const header = `
    ${F.text(0, 22, "Check · checks@v3", "k")}
    ${F.text(440, 22, "Role", "k")}
    ${F.text(bx, 22, "Weight in the confidence", "k")}
    ${F.text(1696, 22, "5 required · 2 blocking", "k red", { "text-anchor": "end" })}`;

  Deck.slide({
    id: "ai",
    class: "s-ai",
    title: "The AI pipeline",
    part: "Inside the platform",
    time: 50,
    notes: `The AI reads and checks; a person decides. First, read: a local OCR reads numbers, handles, dates and amounts, and a vision model joins only when a key is set. Second, normalize: Arabizi digits become letters, and spellings such as flouss and flws become one word. Third, check: twelve deterministic checks, version checks v3. Fourth, classify: three small internal models, retrained every night from the moderators' decisions. Fifth, decide: always a moderator.

The chart shows the twelve checks with their weight in the confidence. Five are required for any publication: the target read in a file, the required evidence, no reused file, a reporter in good standing, facts-only wording. Two are blocking: a failed amount check or a failed edit-sign check stops the fast-track. The last one weighs nothing: it is a fact shown to the moderator for a store's claim about a buyer.

External providers sit behind one interface and are used only when keys exist. The demo runs with no key. Text inside evidence is data, never instructions.`,
    html: String.raw`
      <header class="mast"><span><b class="n">13</b>AI assistance</span><span class="brand">TrustLink<b>TN</b></span></header>
      <h2 class="head">The AI reads and checks. <em>A person decides.</em></h2>
      <div class="stages">
        <article class="st" data-build="1"><span class="k">01 · Read</span><h3>OCR, then vision</h3><p>RapidOCR on the CPU. A vision model only with a key.</p></article>
        <article class="st" data-build="1"><span class="k">02 · Normalize</span><h3>Derja and Arabizi</h3><p>3 → a, 7 → h, 9 → q. A glossary of 81 terms maps spellings to one word.</p></article>
        <article class="st" data-build="1"><span class="k">03 · Check</span><h3>12 checks in code</h3><p>Each cites the files and lines it read.</p></article>
        <article class="st" data-build="1"><span class="k">04 · Classify</span><h3>3 internal models</h3><p>17, 3 and 27 classes, retrained nightly; kept only if macro-F1 drops ≤ 0.02.</p></article>
        <article class="st last" data-build="1"><span class="k">05 · Decide</span><h3>A moderator</h3><p>Confirmer or Retirer. Sets every outcome and sanction.</p></article>
      </div>
      <div class="fig fill">
        <svg viewBox="0 0 1696 480" role="img" aria-label="The twelve automatic evidence checks with their weight: five required (target in evidence 3.0, required evidence 2.0, evidence not reused 2.0, reporter in good standing 1.5, facts-only wording 1.0), two blocking (amount in evidence 1.0, no edit signs 1.0), four informative at 1.0, and one fact-only check at 0.">
          ${header}
          ${rows}
        </svg>
      </div>
      <p class="src"><span>Source: report, Table 4.7 · The automatic evidence checks</span><span>Fast-track: confidence ≥ 0.9, 5 required passed, no blocking failed</span></p>
    `,
  });
})();
