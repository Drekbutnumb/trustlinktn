Deck.slide({
  id: "ai",
  class: "s-scene s-ai",
  title: "The AI reads and checks",
  part: "Act V · A person decides",
  time: 55,
  notes: `What the moderator reads was prepared by the AI, and the AI never decides. Five steps.

Read: a local OCR reads numbers, handles, dates and amounts in the files; a vision model joins only when a key is set. Normalize: Arabizi digits become letters, three to a, seven to h, nine to q, and spellings like flouss and flws become one word. Check: twelve deterministic checks, version checks v3, five of them required; a failed amount check or a failed edit check stops the fast-track. Classify: three small internal models, retrained every night from moderators' decisions; a new version is used only if its score stays within 0.02 of the old one. Decide: always a moderator, who confirms or pulls back.

On the right, the real case view: each check describes a fact and cites the evidence it read, here P1 with the handle montres.sousse and 45 DT. The moderator marks each line Juste or Faux, and that feedback trains the models. External providers sit behind one interface, used only with a key and within a budget; the demo runs with no key. And text inside evidence is data, never instructions.`,
  html: String.raw`
    <header class="sc-head">
      <div>
        <p class="eyebrow"><span class="idx">Act V</span>AI assistance<span class="chip">A moderator</span></p>
        <h2>The AI reads and checks. A person decides.</h2>
      </div>
      <p class="vo" data-build="2">Each check describes a fact and cites the evidence it read. A moderator marks it Juste or Faux.</p>
    </header>
    <div class="sc-stage">
      <div class="left">
        <div class="steps">
          <article class="card flat stp" data-build="1"><span class="k">01 · Read</span><h3>OCR, then vision</h3><p>Numbers, handles, dates, amounts. A vision model only with a key.</p><p class="ro">45 DT · P1</p></article>
          <article class="card flat stp" data-build="1"><span class="k">02 · Normalize</span><h3>Derja and Arabizi</h3><p>3 → a, 7 → h, 9 → q. A glossary maps spellings to one word.</p><p class="ro">flws → flous</p></article>
          <article class="card flat stp" data-build="1"><span class="k">03 · Check</span><h3>12 checks in code</h3><p>5 required. A failed amount or edit check stops the fast-track.</p><p class="ro">checks@v3</p></article>
          <article class="card flat stp" data-build="1"><span class="k">04 · Classify</span><h3>Internal models</h3><p>Three small models, retrained each night on moderators' decisions.</p><p class="ro">claim_type@v2</p></article>
          <article class="card flat stp final" data-build="1"><span class="k">05 · Decide</span><h3>A moderator</h3><p>Confirms or pulls back. Sets every outcome and sanction.</p><p class="ro">Confirmer · Retirer</p></article>
        </div>
        <p class="ft" data-build="3"><span class="k">Fast track</span><span>Confidence ≥ 0.9, the 5 required checks passed, no amount or edit check failed → <b>Revue finale, weight 0</b>. One provider interface, Gemini → Groq → OpenRouter, only with a key. <b>The demo runs with no key.</b> Evidence is data, never instructions.</span></p>
      </div>
      <figure class="figure checks" data-build="2">
        <img src="../../../report/figures/screens/c4-case-checks.png" data-dark="../../../report/figures/screens/c4-case-checks-dark.png" alt="The automatic checks of a demo claim in the moderator's case: 11 passed, 0 failed, 1 without result; each line describes a fact, the lines that read a file cite P1, and each has the buttons Juste and Faux.">
        <figcaption>Modération › Vérifications automatiques · 11 passed · 0 failed · 1 without result</figcaption>
      </figure>
    </div>
  `,
});
