Deck.slide({
  id: "benchmark",
  title: "Evaluation: the evidence benchmark and its limits",
  part: "7 · Evaluation",
  time: 65,
  notes: `The evidence benchmark measures what the checks catch. Seventy-two claims "Payé, rien reçu", eight kinds of case, in three chat languages, Derja in Arabizi, French and Arabic script, for three invented stores. Each case runs through the real code with no AI key: the evidence processing with RapidOCR and the picture signs, the claim service, the twelve checks and the fast-track rule. The screenshots are drawn by the demo seed, not real.

The store, amount and reuse checks caught every forged case of their kind, nine, nine and eighteen, with no false alarm, and every check gave the same answers in the three languages. The edits are the weak point: the edit-sign check sees only the nine edits whose editor wrote its name in the metadata, and the sign inside the picture saw none of the twenty-seven at its default factor of 2.5. So eighteen of the sixty-three forged claims reached Revue finale, all edits without metadata, and the fast-track precision on this set is thirty-three percent: nine genuine claims among twenty-seven. Revue finale weighs nothing, and a moderator confirms or pulls back each of them.

The first run also corrected two rules: the reuse check flagged forty-four of the forty-five clean cases, because two receipts of one payment app look almost identical, and a failed amount or edit check did not stop the fast-track. I kept the factor at 2.5 on purpose: a factor tuned on the set that measures it would prove nothing, and drawn screenshots are cleaner than real ones. The whole run takes about 90 seconds on a Ryzen 7 5800X, CPU only.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>§ 7</b>Evaluation · Evidence benchmark</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>On 72 drawn cases, the store, amount and reuse checks caught every forged case; the edits without metadata did not.</h2>
    <div class="cols-3-2 fill">
      <div class="stack sm" data-build="1">
        <table class="table dense" style="font-size:21px">
          <thead><tr><th>Kind of case (9 each)</th><th>Check that should fail</th><th class="num nw">Caught</th><th class="num">Revue finale</th><th class="num">Non vérifié</th><th class="num nw">Private</th></tr></thead>
          <tbody>
            <tr><th>Genuine</th><td class="code">none</td><td class="num">–</td><td class="num"><b>9</b></td><td class="num">0</td><td class="num">0</td></tr>
            <tr><th>Amount about doubled</th><td class="code">amount_in_evidence</td><td class="num">9</td><td class="num">0</td><td class="num">9</td><td class="num">0</td></tr>
            <tr><th>Another store in the files</th><td class="code">target_in_evidence</td><td class="num">9</td><td class="num">0</td><td class="num">0</td><td class="num">9</td></tr>
            <tr><th>Edited, editor in the EXIF</th><td class="code">no_edit_signs; screenshot_signs</td><td class="num">9; 0</td><td class="num">0</td><td class="num">9</td><td class="num">0</td></tr>
            <tr class="low"><th>Edited, no metadata</th><td class="code">the same two</td><td class="num">0; 0</td><td class="num"><b>9</b></td><td class="num">0</td><td class="num">0</td></tr>
            <tr class="low"><th>Edited after a WhatsApp forward</th><td class="code">the same two</td><td class="num">0; 0</td><td class="num"><b>9</b></td><td class="num">0</td><td class="num">0</td></tr>
            <tr><th>Another reporter's file</th><td class="code">evidence_not_reused</td><td class="num">9</td><td class="num">0</td><td class="num">0</td><td class="num">9</td></tr>
            <tr><th>The same, resized and recompressed</th><td class="code">evidence_not_reused</td><td class="num">9</td><td class="num">0</td><td class="num">0</td><td class="num">9</td></tr>
          </tbody>
        </table>
        <p class="tcap"><b>Table 4</b> · Evidence benchmark: 72 drawn claims “Payé, rien reçu”, 8 kinds × 3 chat languages × 3 invented stores, real code, no AI key, 20 October 2026. No false alarm; the same answers in Derja (Arabizi), French and Arabic script. <span class="r">Report, Table 4.9 · docs/ai-benchmark.md</span></p>
      </div>
      <div class="stack sm">
        <article class="card" style="gap:8px;padding:22px 30px" data-build="2">
          <p class="lab">Fast-track precision</p>
          <p class="big" style="font-size:60px">33%<small>9 genuine of 27 fast-tracked</small></p>
          <div class="bar" aria-hidden="true"><i class="g" style="width:33.3%"></i><i class="f" style="width:66.7%"></i></div>
          <ul class="legend"><li><i class="g"></i>9 genuine</li><li><i class="f"></i>18 forged: edits without metadata</li></ul>
          <p>18 of the 63 forged cases reached Revue finale (weight 0); a moderator confirms or pulls back each one. 27 forged cases stayed private.</p>
        </article>
        <article class="card tint" style="padding:22px 30px" data-build="3">
          <p class="lab grey">Honest limits</p>
          <ul class="facts tight compact">
            <li>Drawn screenshots, cleaner than real ones: <b>the rules behave as designed on clean input</b>, not field accuracy.</li>
            <li>The sign inside the picture saw <b>0 of 27 edits</b> at factor 2.5; a factor tuned on its own test set proves nothing.</li>
            <li>The first run fixed two rules: reuse flagged <b>44 of 45</b> clean cases; a failed amount or edit check did not stop the <span style="white-space:nowrap">fast-track</span>.</li>
          </ul>
        </article>
      </div>
    </div>
    <footer class="foot"><span class="cite">[77] Krawetz, error level analysis · [51] RapidOCR</span><span class="ref">Report, §4.2 Evidence Benchmark · run of 20 October 2026, CPU only</span></footer>
  `,
});
