document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-q" id="q6" data-label="AI errors and injection" data-part="5" data-time="0" data-appendix>
  <p class="eyebrow mono sr"><span class="idx">Q6</span>Appendix · AI safety</p>
  <h2 class="sr" data-vt="q6">AI errors and prompt injection?</h2>
  <ul class="qlist two sr">
    <li><span class="mono">Never decides</span>No AI code sets an outcome or a sanction. A guarantee test checks it.</li>
    <li><span class="mono">One public effect</span>A fast-track to Revue finale, weight 0, until a moderator confirms.</li>
    <li><span class="mono">Cites its sources</span>Outputs cite evidence ids; an id the model was not given is dropped.</li>
    <li><span class="mono">Evidence is data</span>Texts sit in delimited data blocks. A tripwire of 64 phrases flags instructions: that item skips the external AI and trains nothing.</li>
    <li><span class="mono">Sees little</span>Numbers masked before any external call; images re-encoded without metadata.</li>
    <li><span class="mono">Learns safely</span>A new model version is kept only if its macro-F1 falls no more than 0.02. Rollback exists.</li>
  </ul>
  <button type="button" class="backlink mono" data-go="qa"><svg class="li"><use href="#i-back"/></svg>All questions</button>
  <aside class="notes">The AI cannot cause a decision, so its errors stay small. No AI code sets an outcome or a sanction, and a test checks this. Its only public effect is a fast-track with weight zero. Every output cites evidence ids, and an output that cites an id it was not given is dropped. For prompt injection, all user text and OCR text are wrapped as data, and the prompt tells the model to ignore instructions inside. A tripwire of sixty-four phrases in French, English, Arabic, Derja and Arabizi, plus thirteen keys of our own AI answers, looks for text written to steer the AI. When it fires, the moderator sees it as a fact, the external AI is not asked about that item, and no training label is taken from it. A red-team test set checks these three effects. Phone numbers are masked before any external call, and a new model version is used only if its score drops by no more than 0.02.</aside>
</section>
`);
