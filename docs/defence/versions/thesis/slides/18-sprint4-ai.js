Deck.slide({
  id: "sprint4ai",
  title: "Sprint 4: the AI reads and checks, a person decides",
  part: "6 · Contributions",
  time: 50,
  notes: `Sprint four, the AI layer, and the first technical question. The AI reads, normalizes and checks; a person decides. First, read: RapidOCR on the processor reads numbers, handles, dates and amounts; a vision model joins only when a key is set. Second, normalize: Arabizi digits become letters, three to a, seven to h, nine to q, and spellings such as flouss and flws become one word through a glossary of eighty-one starter terms. Third, check: twelve deterministic checks, version checks v3. Fourth, classify: three small scikit-learn models on the CPU, claim type, accusation and help intent, retrained every night from the moderators' decisions, and a new version is used only if its macro-F1 stays within 0.02 of the active one. Fifth, decide: always a moderator.

A router applies one trust order everywhere: a moderator's decision before the external model, before the internal model, before the rules; the risk level of each task says who may answer, and no AI code ever sets an outcome or a sanction. External providers sit behind one function, tried in order, skipped without a key or over their daily budget; the demo runs with no key. And the text inside evidence is data: it sits in delimited blocks, and an output that cites an evidence id it was not given is dropped.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>§ 6</b>Contributions · Sprint 4</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>The AI reads, normalizes and checks; a person decides.</h2>
    <div class="fill stack">
      <div class="pipe" data-build="1">
        <article class="st"><span class="n">01 · Read</span><h3>OCR, then vision</h3><p>RapidOCR on the CPU: numbers, handles, dates, amounts. A vision model only with a key.</p><span class="ro">@montres.sousse · 45 DT</span></article>
        <article class="st"><span class="n">02 · Normalize</span><h3>Derja and Arabizi</h3><p>3 → a, 7 → h, 9 → q; a glossary of 81 terms maps spellings to one word.</p><span class="ro">flouss · flws → flous</span></article>
        <article class="st"><span class="n">03 · Check</span><h3>12 checks in code</h3><p>5 required for any publication; a failed amount or edit check stops the fast-track.</p><span class="ro">checks@v3</span></article>
        <article class="st"><span class="n">04 · Classify</span><h3>Three internal models</h3><p>Claim type (17), accusation (3), help intent (27); retrained nightly, kept if macro-F1 within 0.02.</p><span class="ro">claim_type@v2</span></article>
        <article class="st person"><span class="n">05 · Decide</span><h3>A moderator</h3><p>Confirms or pulls back; sets every outcome and sanction. No AI code can.</p><span class="ro">Confirmer · Retirer</span></article>
      </div>
      <div class="cols-3-2" data-build="2">
        <table class="table">
          <thead><tr><th>Risk</th><th>Who answers</th><th>Tasks</th></tr></thead>
          <tbody>
            <tr><th>Low</th><td>The internal model at once; the teacher re-checks 20% of the calls.</td><td>Suggestions, help answers, the type proposed in the claim window, Derja normalization</td></tr>
            <tr><th>Medium</th><td>The internal model only at confidence ≥ 0.9 and agreement ≥ 0.9 with the teacher; else the teacher.</td><td>Accusation flags, the type recorded on a claim, evidence summaries, the moderator's brief</td></tr>
            <tr><th>High</th><td>The teacher, the rules and a person; never the internal model alone.</td><td>Fast-track, outcomes, sanctions</td></tr>
          </tbody>
        </table>
        <div class="stack sm">
          <p class="note"><b>One interface</b>: provider.complete() tries Gemini, then Groq, then OpenRouter; skipped without a key or over its daily budget. <b>The demo runs with no key.</b></p>
          <p class="note"><b>Evidence is data</b>: texts sit in delimited blocks; outputs cite evidence ids, and an id the model was not given is dropped.</p>
        </div>
      </div>
      <p class="tcap" style="margin-top:-8px"><b>Table 2</b> · Risk levels of the AI tasks and who answers. <span class="r">Report, Table 4.6</span></p>
    </div>
    <footer class="foot"><span class="cite">[51] RapidOCR · [53] [73] scikit-learn · [74] Guo et al. · [76] macro-F1 · [72] OWASP LLM Top 10 · [54]–[56] LLM APIs</span><span class="ref">Report, §4.2, Fig. 4.12</span></footer>
  `,
});
