document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-q s-bench" id="q13" data-label="The evidence benchmark" data-part="5" data-time="0" data-appendix>
  <p class="eyebrow mono sr"><span class="idx">Q13</span>Appendix · Measured</p>
  <h2 class="sr" data-vt="q13">How well do the evidence checks work?</h2>
  <p class="msub sr">72 drawn cases (8 kinds × 3 chat languages × 3 invented stores) through the real code, with no AI key · run of 20 October 2026</p>
  <div class="bench sr">
    <div class="bcol">
      <table class="btab">
        <thead><tr><th class="mono" scope="col">Check</th><th class="mono" scope="col">Built to see</th><th class="mono n" scope="col">Caught</th><th class="mono n" scope="col">False alarms</th></tr></thead>
        <tbody>
          <tr><th class="mono" scope="row">target_in_evidence</th><td>Another store</td><td class="n">9/9</td><td class="n">0</td></tr>
          <tr><th class="mono" scope="row">amount_in_evidence</th><td>A wrong amount</td><td class="n">9/9</td><td class="n">0</td></tr>
          <tr><th class="mono" scope="row">evidence_not_reused</th><td>A reused file or copy</td><td class="n">18/18</td><td class="n">0</td></tr>
          <tr><th class="mono" scope="row">no_edit_signs</th><td>An edit (EXIF)</td><td class="n">9/27</td><td class="n">0</td></tr>
          <tr class="low"><th class="mono" scope="row">screenshot_signs</th><td>An edit (pixels)</td><td class="n">0/27</td><td class="n">0</td></tr>
        </tbody>
      </table>
      <p class="bnote">The 6 other checks passed on all 72 cases; the 12th applies only to a store's claim. Each check scored the same in Derja (Arabizi), French and Arabic script.</p>
    </div>
    <article class="panel bft">
      <p class="mono lab">Fast-track to Revue finale</p>
      <p class="big2">33%<small>precision</small></p>
      <div class="bbar" aria-hidden="true"><i class="e" style="--f:18"></i><i class="g" style="--f:9"></i></div>
      <ul class="blegend"><li class="e">18 forged</li><li>9 genuine</li></ul>
      <p class="bline">All 9 genuine claims reached it, and 18 of the 63 forged ones: every edit saved without metadata. 18 more went public as Non vérifié; 27 stayed private.</p>
    </article>
    <article class="panel bfac">
      <p class="mono lab">The sign in the picture, at other factors</p>
      <table class="ftab">
        <tbody>
          <tr><th scope="row">Factor</th><td class="n cur">2.5</td><td class="n">2.0</td><td class="n">1.8</td><td class="n">1.5</td></tr>
          <tr><th scope="row">Seen</th><td class="n cur">0/9</td><td class="n">6/9</td><td class="n">9/9</td><td class="n">9/9</td></tr>
        </tbody>
      </table>
      <p class="bline">Edits of a forwarded receipt. No false alarm on the 45 clean cases at any factor. The default stays 2.5 on purpose: a factor tuned on the set that measures it proves nothing.</p>
    </article>
  </div>
  <p class="qfoot sr">Drawn screenshots are cleaner than real ones: the rules behave as designed, field accuracy is not measured yet. <span>Revue finale weighs 0: a moderator confirms or pulls back every one.</span></p>
  <button type="button" class="backlink mono" data-go="qa"><svg class="li"><use href="#i-back"/></svg>All questions</button>
  <aside class="notes">I measured the checks with a benchmark of seventy-two cases: eight kinds of claim, the chat in Derja written in Arabizi, in French and in Arabic script, and three invented stores. Each case runs through the real code: the evidence processing with the local OCR, the claim filing, the twelve checks and the fast-track rule, with no AI key. The screenshots are drawn, not real. The store, amount and reuse checks caught every problem they were built for, with no false alarm. The EXIF check caught the nine edits whose editor wrote its name in the file, and the sign inside the picture saw none of the twenty-seven edits at today's factor. So the fast-track precision is thirty-three percent: all nine genuine claims reached Revue finale, and so did eighteen forged ones, every edit saved without metadata. Revue finale weighs zero, and a moderator confirms or pulls back each one. On the edits of a forwarded receipt, a lower factor would see them: six of nine at 2.0, all nine at 1.8, with no false alarm on the forty-five clean cases; the eighteen edits saved again at their own quality are seen at no factor. I kept 2.5 on purpose, because a factor tuned on the set that measures it would prove nothing, and drawn screenshots are cleaner than real ones. The first run of the benchmark also found two problems that are now fixed: the reuse check flagged forty-four of the forty-five clean cases, because two receipts of one payment app look almost the same, so two near-identical pictures now count as one only when their numbers agree; and a failed amount or edit check did not stop the fast-track, so twenty-seven of fifty-four forged cases reached it. Now those two checks block it.</aside>
</section>
`);
