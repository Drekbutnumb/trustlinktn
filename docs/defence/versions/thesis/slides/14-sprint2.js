Deck.slide({
  id: "sprint2",
  title: "Sprint 2: claims, evidence, moderation",
  part: "6 · Contributions",
  time: 55,
  notes: `Sprint two built the core of the proposal. A claim is filed with a title, a story in Derja, French or Arabic, and at least one photo or screenshot; a PDF or a video alone is not enough. Its files never pass through the API: a presigned URL valid fifteen minutes sends the bytes straight to storage, and the server then computes the SHA-256 itself, a perceptual hash that finds the same photo resized in another claim, the faces to mask, and the text read by RapidOCR. A PDF is rendered to pages first, so a D17 or bank receipt sent as a PDF is read like a screenshot.

The claim stays private, and PostgreSQL triggers keep it immutable: entries cannot be modified, claims cannot be deleted. A moderator approves it only after ticking that the reported target appears in the evidence; without the tick, the API refuses the approval. This matters because after approval the reported party sees the originals, so a mistyped number must never show private screenshots to a stranger. Then the reported side answers in turns, three per side, each with evidence; an outcome is a fact, a resolved outcome needs both parties, and each side can appeal once, within seven days, to another moderator.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>§ 6</b>Contributions · Sprint 2</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>A claim is an immutable record with evidence; a moderator approves it only if the target appears in the evidence.</h2>
    <div class="fill stack">
      <div class="cols-3-2" style="flex:0 0 370px;grid-template-rows:minmax(0,1fr);align-items:stretch">
        <figure class="fig uml" data-build="1">
          <div class="img" style="padding:8px"><img src="../../../report/uml/out/c3-state-claim.png" alt="State diagram of a claim: filed with one photo at least into Submitted (private) with In review and Evidence requested; approved or published by the automatic checks into Published, Open for replies with Awaiting response, Disputed and Unanswered; closed by moderation, resolved by agreement, or removed by moderation; an overturned appeal sends a claim back."></div>
          <figcaption><b>Fig. 7</b> · State diagram of a claim: private until approved or published by the checks, then open for replies. <span class="r">Report, Fig. 3.14</span></figcaption>
        </figure>
        <figure class="fig cover" data-build="2">
          <div class="img"><img src="../../../report/figures/screens/c3-mod-case.png" data-dark="../../../report/figures/screens/c3-mod-case-dark.png" alt="The moderator's approval dialog Approuver la réclamation, with the required box La cible signalée apparaît dans les preuves ticked for facebook @electro.bizerte.demo, an optional type and internal note, and the reminder that a change goes through an appeal."></div>
          <figcaption><b>Fig. 8</b> · Approving a claim: the box “La cible signalée apparaît dans les preuves” is required. <span class="r">Report, Fig. 3.16</span></figcaption>
        </figure>
      </div>
      <div class="cols-3 stretch">
        <article class="card tint" data-build="3"><p class="lab">Evidence pipeline</p><ul class="facts tight"><li>Presigned PUT, 15 min; the server computes <b>SHA-256</b>, a 64-bit <b>pHash</b>, faces (YuNet), text (RapidOCR).</li><li>A PDF is rendered to pages (pypdfium2) and read like a screenshot.</li></ul></article>
        <article class="card tint" data-build="4"><p class="lab">Who opens an original</p><ul class="facts tight"><li>The uploader; the reported party <b>once a moderator approved</b>; staff, with a reason outside their cases, audited.</li><li>The public: only a masked copy a moderator confirmed, in public disputes.</li></ul></article>
        <article class="card tint" data-build="5"><p class="lab">Right of reply</p><ul class="facts tight"><li><b>3 turns per side</b>, 10 days each; entries never edited; triggers refuse deletion.</li><li>Outcomes are facts; a resolved outcome needs both parties; an appeal, once, within 7 days, to another moderator.</li></ul></article>
      </div>
    </div>
    <footer class="foot"><span class="cite">[65] S3 presigned URLs · [66] ImageHash · [67] YuNet · [51] RapidOCR · [68] pypdfium2 · [70] CREATE TRIGGER</span><span class="ref">Report, §3.2, Table 3.7, Fig. 3.11–3.17</span></footer>
  `,
});
