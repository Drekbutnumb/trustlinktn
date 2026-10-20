Deck.slide({
  id: "benchmark",
  class: "s-bench",
  title: "The proof: the evidence benchmark",
  part: "Epilogue · Behind the story",
  time: 55,
  notes: `Then the evidence checks, measured with a benchmark of seventy-two cases: eight kinds of claim, the chat in Derja written in Arabizi, in French and in Arabic script, and three invented stores. Each case runs through the real code, the local OCR, the claim filing, the twelve checks and the fast-track rule, with no AI key, as in the demo.

The store, amount and reuse checks caught every problem they were built for, with no false alarm. The EXIF check caught the nine edits whose editor wrote its name in the file, and the sign inside the picture saw none of the twenty-seven edits at today's factor, 2.5. So the fast-track precision is thirty-three percent: all nine genuine claims reached Revue finale, and so did eighteen forged ones, every edit saved without metadata. Revue finale weighs zero, and a moderator confirms or pulls back each one.

On the edits of a forwarded receipt a lower factor would see them, six of nine at 2.0, all nine at 1.8, with no false alarm on the forty-five clean cases. I kept 2.5 on purpose: a factor tuned on the set that measures it proves nothing. And the honest limit: these screenshots are drawn, not real. The rules behave as designed on clean input; field accuracy is not measured yet.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Epilogue</span>The proof · the evidence benchmark</p>
    <h2>Measured, with its limits.</h2>
    <p class="msub">72 drawn cases · 8 kinds × 3 chat languages × 3 invented stores · the real code, no AI key · run of 20 October 2026 · checks@v3</p>
    <div class="bench fill">
      <div data-build="1">
        <table class="table">
          <thead><tr><th scope="col">Check</th><th scope="col">Built to see</th><th scope="col" class="num">Caught</th><th scope="col" class="num">False alarms</th></tr></thead>
          <tbody>
            <tr><th scope="row" class="mono">target_in_evidence</th><td>Another store</td><td class="num">9 / 9</td><td class="num">0</td></tr>
            <tr><th scope="row" class="mono">amount_in_evidence</th><td>A wrong amount</td><td class="num">9 / 9</td><td class="num">0</td></tr>
            <tr><th scope="row" class="mono">evidence_not_reused</th><td>A reused file or copy</td><td class="num">18 / 18</td><td class="num">0</td></tr>
            <tr><th scope="row" class="mono">no_edit_signs</th><td>An edit (EXIF)</td><td class="num">9 / 27</td><td class="num">0</td></tr>
            <tr><th scope="row" class="mono low">screenshot_signs</th><td class="low">An edit (pixels)</td><td class="num low">0 / 27</td><td class="num">0</td></tr>
          </tbody>
        </table>
        <p class="bnote">The 6 other checks passed on all 72 cases; the 12th applies only to a store's claim. Each check scored the same in Derja (Arabizi), French and Arabic script.</p>
      </div>
      <div class="side">
        <article class="card flat" data-build="2">
          <span class="k">Fast-track to Revue finale</span>
          <p class="big">33%<small>precision</small></p>
          <div class="bbar" aria-hidden="true"><i style="flex:18;background:var(--chart-3)"></i><i style="flex:9;background:var(--red)"></i></div>
          <p>All 9 genuine claims reached it, and 18 of the 63 forged ones: every edit saved without metadata. 27 forged cases stayed private for a moderator.</p>
        </article>
        <article class="card flat" data-build="3">
          <span class="k">The sign in the picture, at other factors</span>
          <table class="ftab"><tbody>
            <tr><th scope="row">Factor</th><td class="cur">2.5</td><td>2.0</td><td>1.8</td><td>1.5</td></tr>
            <tr><th scope="row">Forwarded edits seen</th><td class="cur">0 / 9</td><td>6 / 9</td><td>9 / 9</td><td>9 / 9</td></tr>
          </tbody></table>
          <p>No false alarm on the 45 clean cases at any factor. The default stays 2.5: a factor tuned on the set that measures it proves nothing.</p>
        </article>
      </div>
    </div>
    <p class="limit" data-build="4"><span class="k">Limit</span><span><b>Drawn screenshots, not real ones.</b> The rules behave as designed on clean input; field accuracy is not measured yet. Revue finale weighs 0: a moderator confirms or pulls back every one.</span></p>
  `,
});
