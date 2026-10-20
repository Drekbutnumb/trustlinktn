Deck.slide({
  id: "q6",
  class: "s-q",
  title: "Q6 · AI errors and injection",
  part: "Appendix",
  time: 0,
  notes: `The AI cannot cause a decision, so its errors stay small. No AI code sets an outcome or a sanction, and a guarantee test checks this. Its only public effect is a fast-track with weight zero. Every output cites evidence ids, and an output that cites an id it was not given is dropped.

For prompt injection, all user text and OCR text are wrapped as data. A tripwire of sixty-four phrases in French, English, Arabic, Derja and Arabizi, plus thirteen keys of our own AI answers, looks for text written to steer the AI. When it fires, the moderator sees it as a fact, the external AI is not asked about that item, and no training label is taken from it. A red-team set checks these three effects. Phone numbers are masked before any external call, and a new model version is used only if its macro-F1 drops by no more than 0.02.`,
  html: String.raw`
    <header class="mast"><span><b class="n">Q6</b>Appendix · AI safety</span><span class="brand">TrustLink<b>TN</b></span></header>
    <h2 class="head">AI errors and <em>prompt injection</em>?</h2>
    <button type="button" class="back" data-go="qa">All questions</button>
    <ul class="qlist two fill">
      <li data-build="1"><span class="k">Never decides</span><span>No AI code sets an outcome or a sanction. A guarantee test checks it.</span></li>
      <li data-build="1"><span class="k">One public effect</span><span>A fast-track to Revue finale, weight 0, until a moderator confirms.</span></li>
      <li data-build="2"><span class="k">Cites its sources</span><span>Outputs cite evidence ids; an id the model was not given is dropped.</span></li>
      <li data-build="2"><span class="k">Evidence is data</span><span>Texts sit in delimited data blocks. A tripwire of 64 phrases and 13 keys flags steering text: that item skips the external AI and trains nothing.</span></li>
      <li data-build="3"><span class="k">Sees little</span><span>Numbers masked before any external call; images re-encoded without metadata.</span></li>
      <li data-build="3"><span class="k">Learns safely</span><span>A new model version is kept only if its macro-F1 falls no more than 0.02. Rollback exists.</span></li>
    </ul>
    <p class="src"><span>Source: report, Chapter 4 · Risk levels (Table 4.6), the tripwire, models that learn</span><span>Red-team set: 10 poisoned texts, 8 ordinary texts, 3 poisoned screenshots</span></p>
  `,
});
