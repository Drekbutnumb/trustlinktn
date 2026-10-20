Deck.slide({
  id: "sprint4checks",
  title: "Sprint 4: twelve deterministic checks and the fast-track",
  part: "6 · Contributions",
  time: 45,
  notes: `Here are the twelve checks, in the order the worker runs them. Five are required for any publication: the reported target read in a file, the evidence groups the type requires, no file reused from another reporter's claim, a reporter in good standing, and no label word. Two are blocking: a failed amount check or a failed edit-sign check stops the fast-track, and only when it failed, not when it could not run. The others add to the confidence: consistent dates, a confident type, the signs inside a picture, and the tripwire for text written to steer an AI. The twelfth is a fact only, for a store's claim about a buyer.

The confidence is the weighted share of the checks that passed. A claim is fast-tracked to "Revue finale" when the confidence is at least 0.9, the five required checks passed, no blocking check failed and no image is still being processed. On the right, the real case of the demo: eleven checks passed, the twelfth does not apply, and the target, date and amount lines cite the words they read; every line has "Juste" and "Faux" for the moderator, whose verdicts measure the AI on real cases. PaddleOCR read 97% of the Arabic letters on 27 drawn screenshots and is kept as an option.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>§ 6</b>Contributions · Sprint 4</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>Twelve deterministic checks: five required for any publication, two blocking for the fast-track.</h2>
    <div class="cols-3-2 fill">
      <div class="stack sm" data-build="1">
        <table class="table dense" style="font-size:19px;table-layout:fixed">
          <colgroup><col style="width:31%"><col style="width:48%"><col style="width:7%"><col style="width:14%"></colgroup>
          <thead><tr><th>Check</th><th>What it verifies</th><th class="num">Wt.</th><th>Role</th></tr></thead>
          <tbody>
            <tr><td class="code">target_in_evidence</td><td>The reported target is read in a file</td><td class="num">3.0</td><td class="nw"><b>Required</b></td></tr>
            <tr><td class="code">required_evidence</td><td>Files cover every evidence group of the type</td><td class="num">2.0</td><td class="nw"><b>Required</b></td></tr>
            <tr><td class="code">evidence_not_reused</td><td>No other reporter's file: SHA-256 or picture</td><td class="num">2.0</td><td class="nw"><b>Required</b></td></tr>
            <tr><td class="code">reporter_in_good_standing</td><td>Account ≥ 7 days, credibility ≥ 0.5, no strike</td><td class="num">1.5</td><td class="nw"><b>Required</b></td></tr>
            <tr><td class="code">facts_only_wording</td><td>No label word in title, entries or storyline</td><td class="num">1.0</td><td class="nw"><b>Required</b></td></tr>
            <tr><td class="code">dates_consistent</td><td>A date in a file within 30 days of the incident</td><td class="num">1.0</td><td class="nw">–</td></tr>
            <tr><td class="code">amount_in_evidence</td><td>The claim's amount read in a file, within 5%</td><td class="num">1.0</td><td class="nw">Blocking</td></tr>
            <tr><td class="code">no_edit_signs</td><td>No editor in the metadata, no two versions</td><td class="num">1.0</td><td class="nw">Blocking</td></tr>
            <tr><td class="code">type_confident</td><td>The type model agrees, or reads a type ≥ 0.7</td><td class="num">1.0</td><td class="nw">–</td></tr>
            <tr><td class="code">screenshot_signs</td><td>No clock, error-level or screen-size sign</td><td class="num">1.0</td><td class="nw">–</td></tr>
            <tr><td class="code">no_instruction_text</td><td>No text written to steer an AI</td><td class="num">1.0</td><td class="nw">–</td></tr>
            <tr><td class="code">filed_after_being_reported</td><td>A store's claim: the buyer's earlier claims</td><td class="num">0</td><td class="nw">Fact only</td></tr>
          </tbody>
        </table>
        <p class="tcap"><b>Table 3</b> · The twelve checks, checks@v3. Fast-track: confidence ≥ 0.9, the 5 required passed, no blocking check failed, no image pending; otherwise Non vérifié; a failed required check keeps the claim private. <span class="r">Report, Table 4.7</span></p>
      </div>
      <figure class="fig cover" data-build="2">
        <div class="img"><img src="../../../report/figures/screens/c4-case-checks.png" data-dark="../../../report/figures/screens/c4-case-checks-dark.png" alt="The part Vérifications automatiques of a moderator's case: type Précommande jamais livrée, 11 checks passed, 0 not passed, 1 without result; the first lines Cible visible dans les preuves (weight 3, citing P1 · montres.sousse), Preuves demandées par le type, Preuves non réutilisées ailleurs, each with the buttons Juste and Faux."></div>
        <figcaption><b>Fig. 13</b> · The checks in a real case of the demo: 11 passed, the 12th does not apply, each line cites what it read and carries “Juste” / “Faux”. <span class="r">Report, Fig. 4.15</span></figcaption>
      </figure>
    </div>
    <footer class="foot"><span class="cite">[77] Krawetz, error level analysis · [51] RapidOCR · [78] PaddleOCR</span><span class="ref">Report, §4.2, Table 4.8</span></footer>
  `,
});
