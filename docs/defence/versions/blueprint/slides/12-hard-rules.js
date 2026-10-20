Deck.slide({
  id: "rules",
  class: "s-rules",
  title: "Hard rules as guarantees",
  part: "Guarantees",
  time: 90,
  notes: `Eight rules guide the product, and each one is enforced in the code, not only in the screens, with a test or a lab scenario that proves it.

Evidence is mandatory: a deferred database trigger refuses, at commit, any entry without a file, and the claim window cannot send without a photo. Facts, never labels: label words are refused everywhere, and the abuse lab shows a label word stopped. Threads are controlled: triggers forbid deleting a claim, an entry or a file, and an entry can never be edited; the abuse lab tries to delete a claim and fails.

Public versus private: only stores and delivery companies have public threads, and a guarantee test proves that no route lists reported people. The AI assists: a guarantee test proves that no AI code sets an outcome or a sanction, and a red-team set checks the injection tripwire. Two-sided: one gate, has verified store, guards every store action.

Protected data: numbers are an HMAC plus a ciphertext; tests prove that no public answer carries a full number, that no GET route accepts a number, that evidence access matches its table down to the 404, and that no log line holds a number. And the score stays internal: no store answer carries it.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">12</span>Guarantees</p>
    <h2>Eight rules, enforced in the code and proved by a test.</h2>
    <table class="table fill">
      <thead><tr><th></th><th>Rule</th><th>Enforced by</th><th>Proved by</th></tr></thead>
      <tbody>
        <tr data-build="1"><td class="r">R1</td><td class="rule">Evidence is mandatory</td><td>A deferred PostgreSQL trigger refuses at commit any entry without a file; <code>claim_min_photos</code>.</td><td>The claim window cannot send without a photo; the benchmark's <code>required_evidence</code> passed on all 72 cases.</td></tr>
        <tr data-build="1"><td class="r">R2</td><td class="rule">Facts, never labels</td><td><code>label_words</code> refused in claims, posts, comments, names, conversations, hashtags; check <code>facts_only_wording</code>.</td><td>Abuse lab: a label word, stopped. An external assistant answer holding one is replaced by the rules.</td></tr>
        <tr data-build="2"><td class="r">R3</td><td class="rule">Controlled threads</td><td>Triggers: claims, entries and evidence cannot be deleted; an entry never changes; claimant, target and direction are fixed.</td><td>Abuse lab: deleting a claim, stopped. 3 turns of 10 days, outcomes as facts, one appeal.</td></tr>
        <tr data-build="2"><td class="r">R4</td><td class="rule">Public vs private</td><td>Public threads only for stores and delivery companies; people, buyers, agents and numbers are lookup-only.</td><td>Guarantee test: no route lists reported people.</td></tr>
        <tr data-build="3"><td class="r">R5</td><td class="rule">The AI assists</td><td>Router risk levels; its one public effect is a fast-track with weight 0; evidence text sits in delimited data blocks.</td><td>Guarantee test: no AI code sets an outcome or a sanction. A red-team set of 10 poisoned texts, 8 ordinary, 3 screenshots.</td></tr>
        <tr data-build="3"><td class="r">R6</td><td class="rule">Two-sided</td><td>One gate, <code>has_verified_store</code>, on every store action; only verified stores report buyers, in private.</td><td>Abuse lab: a store answering for another, stopped. Buyer reports watermarked and logged.</td></tr>
        <tr data-build="4"><td class="r">R7</td><td class="rule">Protected data</td><td>Numbers as HMAC + AES-GCM; originals seen by the parties and staff only, each opening audited.</td><td>Tests: no public answer carries a full number; no GET route accepts one; evidence access matches its table down to the 404; no log line holds a number.</td></tr>
        <tr data-build="4"><td class="r">R8</td><td class="rule">An internal score</td><td>No API returns the number; the public sees evidence-state tiers.</td><td>Guarantee test: no store answer carries the score.</td></tr>
      </tbody>
    </table>
  `,
});
