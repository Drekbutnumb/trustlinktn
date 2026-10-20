Deck.slide({
  id: "q6",
  class: "s-q",
  title: "Q6 · AI errors and injection",
  part: "Appendix",
  time: 0,
  notes: `The AI cannot cause a decision. No AI code sets an outcome or a sanction, and a test checks it. Its only public effect is a fast-track with weight zero.

Outputs cite evidence ids, and an unknown id is dropped. Evidence text is wrapped as data, and a tripwire of 64 phrases flags text written to steer the AI: that item skips the external AI. Numbers are masked before any external call, and a new model is kept only if its score drops by no more than 0.02.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Q6</span>Appendix · AI safety</p>
    <h2>AI errors and prompt injection?</h2>
    <ul class="qlist wide fill">
      <li><span class="k">Never decides</span><span>No AI code sets an outcome or a sanction. A guarantee test checks it.</span></li>
      <li><span class="k">One public effect</span><span>A fast-track to Revue finale, weight 0, until a moderator confirms.</span></li>
      <li><span class="k">Cites its sources</span><span>Outputs cite evidence ids; an id the model was not given is dropped.</span></li>
      <li><span class="k">Evidence is data</span><span>Texts sit in delimited data blocks. A tripwire of 64 phrases flags instructions: that item skips the external AI and trains nothing.</span></li>
      <li><span class="k">Sees little</span><span>Numbers masked before any external call; images re-encoded without metadata.</span></li>
      <li><span class="k">Learns safely</span><span>A new model version is kept only if its macro-F1 falls no more than 0.02. Rollback exists.</span></li>
    </ul>
    <button type="button" class="backlink" data-go="qa">All questions</button>
  `,
});
