Deck.slide({
  id: "q8",
  class: "s-q s-bench",
  title: "Q8 · The evidence benchmark",
  part: "Appendix",
  time: 0,
  notes: `I ran 72 drawn cases through the real code, with no AI key: eight kinds of claim, three chat languages, three invented stores. The store, amount and reuse checks caught every problem, with no false alarm.

The EXIF check caught nine of 27 edits, and the picture sign none. So fast-track precision is 33 percent: all nine genuine claims reached Revue finale, and so did 18 forged ones. Revue finale weighs zero; a moderator decides. I kept factor 2.5 on purpose: tuning on the measuring set proves nothing.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Q8</span>Appendix · Measured</p>
    <h2>How well do the evidence checks work?</h2>
    <div class="cols-3-2 fill">
      <div class="stack sm">
        <table class="table" data-build="1">
          <thead><tr><th>Check</th><th>Built to see</th><th class="num">Caught</th><th class="num">False alarms</th></tr></thead>
          <tbody>
            <tr><td class="k">target_in_evidence</td><td>Another store</td><td class="n">9/9</td><td class="n">0</td></tr>
            <tr><td class="k">amount_in_evidence</td><td>A wrong amount</td><td class="n">9/9</td><td class="n">0</td></tr>
            <tr><td class="k">evidence_not_reused</td><td>A reused file or copy</td><td class="n">18/18</td><td class="n">0</td></tr>
            <tr><td class="k">no_edit_signs</td><td>An edit (EXIF)</td><td class="n">9/27</td><td class="n">0</td></tr>
            <tr><td class="k">screenshot_signs</td><td>An edit (pixels)</td><td class="n low">0/27</td><td class="n">0</td></tr>
          </tbody>
        </table>
        <p class="small" data-build="2">The 6 other checks passed on all 72 cases; the 12th applies only to a store's claim.</p>
      </div>
      <div class="stack sm">
        <article class="card accent" data-build="3">
          <p class="spec"><b>Fast-track to Revue finale</b></p>
          <p class="big"><b>33%</b><span>precision</span></p>
          <p class="small soft">All 9 genuine claims and 18 forged ones reached it. 18 more went public as Non vérifié; 27 stayed private.</p>
        </article>
        <article class="card" data-build="4">
          <p class="spec"><b>The sign in the picture, at other factors</b></p>
          <table class="table">
            <thead><tr><th>Factor</th><th class="num">2.5</th><th class="num">2.0</th><th class="num">1.8</th><th class="num">1.5</th></tr></thead>
            <tbody><tr><td>Edits seen</td><td class="n">0/9</td><td class="n">6/9</td><td class="n">9/9</td><td class="n">9/9</td></tr></tbody>
          </table>
          <p class="small soft">No false alarm on the 45 clean cases; 2.5 kept on purpose.</p>
        </article>
      </div>
    </div>
    <p class="qfoot" data-build="5">72 drawn cases: 8 kinds × 3 chat languages × 3 invented stores · 20 October 2026 · no AI key.</p>
    <button type="button" class="backlink" data-go="qa">All questions</button>
    <p class="foot"><span>docs/ai-benchmark.md</span></p>
  `,
});
