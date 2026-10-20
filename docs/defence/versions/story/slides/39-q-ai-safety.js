Deck.slide({
  id: "q6",
  class: "s-q",
  title: "Q6 · AI errors and injection",
  part: "Appendix · Questions",
  time: 0,
  notes: `The AI cannot cause a decision, so its errors stay small. No AI code sets an outcome or a sanction, and a test checks this. Its only public effect is a fast-track with weight zero. Every output cites evidence ids, and an output that cites an id it was not given is dropped. For prompt injection, all user text and OCR text are wrapped as data, and the prompt tells the model to ignore instructions inside. A tripwire of sixty-four phrases in French, English, Arabic, Derja and Arabizi, plus thirteen keys of our own AI answers, looks for text written to steer the AI. When it fires, the moderator sees it as a fact, the external AI is not asked about that item, and no training label is taken from it. Phone numbers are masked before any external call, and a new model version is used only if its score drops by no more than 0.02.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Q6</span>Appendix · AI safety</p>
    <h2>AI errors and prompt injection?</h2>
    <ul class="qlist two">
      <li><span>Never decides</span><p>No AI code sets an outcome or a sanction. A guarantee test checks it.</p></li>
      <li><span>One public effect</span><p>A fast-track to Revue finale, weight 0, until a moderator confirms.</p></li>
      <li><span>Cites its sources</span><p>Outputs cite evidence ids; an id the model was not given is dropped.</p></li>
      <li><span>Evidence is data</span><p>Texts sit in delimited data blocks. A tripwire of 64 phrases flags instructions: that item skips the external AI and trains nothing.</p></li>
      <li><span>Sees little</span><p>Numbers masked before any external call; images re-encoded without metadata.</p></li>
      <li><span>Learns safely</span><p>A new model version is kept only if its macro-F1 falls no more than 0.02. Rollback exists.</p></li>
    </ul>
    <button type="button" class="back" data-go="qa">All questions</button>
  `,
});
