Deck.slide({
  id: "checks",
  class: "s-checks",
  title: "The twelve checks",
  part: "The claim pipeline",
  time: 80,
  notes: `On every filed claim, the worker runs twelve checks written in code, version checks v3, in this order. Each returns passed, not passed or could not run, and lists the files it found something in. The target, amount and date checks also keep the OCR lines they read, so the moderator's chip reads, for example, P1, 45 dinars, and opens those lines boxed on the original.

Five checks are required: the target read in a file, the evidence groups of the type, no reused file, a reporter in good standing, and no label word. A required check must pass for any publication.

Two checks are blocking: the amount read in a file, and no edit sign in the metadata. A blocking check stops only the fast-track, and only when it failed, not when it could not run. Both came from the benchmark: before it, a failed amount or edit check removed one point of weight and left the confidence above the threshold.

The last four inform the moderator; the twelfth is a fact only, for a store's claim about a buyer. The confidence is the weighted share of the checks that passed among those that could run.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">08</span>The claim pipeline · 2 of 3</p>
    <h2>Twelve checks in code, <span class="mono">checks@v3</span>: five required, two blocking.</h2>
    <div class="cols-2 fill" style="grid-template-columns:1fr 440px">
      <table class="table">
        <thead><tr><th>#</th><th>Check</th><th>What it verifies</th><th class="num">Weight</th><th>Role</th></tr></thead>
        <tbody>
          <tr class="req" data-build="1"><td>1</td><td class="name">target_in_evidence</td><td>The reported number, wallet, store handle or company name is read in a file.</td><td class="w">3.0</td><td class="role">Required</td></tr>
          <tr class="req" data-build="1"><td>2</td><td class="name">required_evidence</td><td>The files cover every evidence group the claim type requires.</td><td class="w">2.0</td><td class="role">Required</td></tr>
          <tr class="req" data-build="1"><td>3</td><td class="name">evidence_not_reused</td><td>No file of another reporter's claim: same SHA-256, or same picture (pHash within 6 bits) whose numbers agree.</td><td class="w">2.0</td><td class="role">Required</td></tr>
          <tr class="req" data-build="1"><td>4</td><td class="name">reporter_in_good_standing</td><td>Account at least 7 days old, credibility at least 0.5, no strike, no dismissed claim, no restriction.</td><td class="w">1.5</td><td class="role">Required</td></tr>
          <tr class="req" data-build="1"><td>5</td><td class="name">facts_only_wording</td><td>No label word in the title, the entries or the storyline.</td><td class="w">1.0</td><td class="role">Required</td></tr>
          <tr class="inf" data-build="3"><td>6</td><td class="name">dates_consistent</td><td>A date read in a file lies within 30 days of the incident.</td><td class="w">1.0</td><td class="role">Informs</td></tr>
          <tr class="blk" data-build="2"><td>7</td><td class="name">amount_in_evidence</td><td>The claim's amount is read in a file, within 5%.</td><td class="w">1.0</td><td class="role">Blocking</td></tr>
          <tr class="blk" data-build="2"><td>8</td><td class="name">no_edit_signs</td><td>No image editor in the metadata, no two versions of one screenshot.</td><td class="w">1.0</td><td class="role">Blocking</td></tr>
          <tr class="inf" data-build="3"><td>9</td><td class="name">type_confident</td><td>The claim-type model agrees with the reporter's type, or reads a fitting type at 0.7 or more.</td><td class="w">1.0</td><td class="role">Informs</td></tr>
          <tr class="inf" data-build="3"><td>10</td><td class="name">screenshot_signs</td><td>No sign inside a picture: a clock earlier than the messages, a line compressed differently, a size of no phone.</td><td class="w">1.0</td><td class="role">Informs</td></tr>
          <tr class="inf" data-build="3"><td>11</td><td class="name">no_instruction_text</td><td>No text written to steer an AI in the claim, its entries or what was read from its files.</td><td class="w">1.0</td><td class="role">Informs</td></tr>
          <tr class="fact" data-build="3"><td>12</td><td class="name">filed_after_being_reported</td><td>For a store's claim about a buyer: the buyer's earlier claims against that store and the days between.</td><td class="w">0</td><td class="role">Fact only</td></tr>
        </tbody>
      </table>
      <div class="side stack sm">
        <article class="card" data-build="1"><p class="spec"><b>Required</b> · 5</p><p>Must pass for any publication. They protect the reported side, who receives the evidence as soon as the claim is published.</p></article>
        <article class="card" data-build="2"><p class="spec"><b>Blocking</b> · 2</p><p>Stop only the fast-track, and only when they failed, not when they could not run. A setting: <span class="mono">ai_fast_track_blocking_checks</span>.</p></article>
        <article class="card" data-build="3"><p class="spec"><b>Confidence</b></p><p class="fx">passed weight ÷ weight of the checks that could run</p><p>Each check cites the files it read; target, amount and date keep their OCR lines, boxed on the original.</p></article>
      </div>
    </div>
  `,
});
