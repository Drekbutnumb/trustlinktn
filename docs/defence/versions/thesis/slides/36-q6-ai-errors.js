Deck.slide({
  id: "q6",
  title: "Q6 · AI errors and prompt injection",
  part: "Appendix",
  time: 0,
  notes: `The AI cannot cause a decision, so its errors stay small. No AI code sets an outcome or a sanction, and a guarantee test checks it. Its only public effect is a fast-track with weight zero. Every output cites evidence ids, and an output that cites an id it was not given is dropped. For prompt injection, user texts and OCR text are wrapped as data, and the prompt tells the model to ignore instructions inside. A tripwire of sixty-four phrases in French, English, Arabic, Derja and Arabizi, plus thirteen keys of our own AI answers, looks for text written to steer the AI; when it fires, the moderator sees it as a fact, the external model is not asked about that item, and no training label is taken from it. A red-team set checks these three effects. Phone numbers are masked before any external call, and a new model version is used only if its macro-F1 drops by no more than 0.02.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>Q6</b>Appendix · AI safety</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>The AI cannot cause a decision, so its errors stay small; injected text becomes a fact, not an instruction.</h2>
    <dl class="kv wide fill" data-build="1">
      <div><dt>Never decides</dt><dd>No AI code sets an outcome or a sanction; a guarantee test checks it. One public effect: a fast-track to Revue finale, weight 0.</dd></div>
      <div><dt>Cites its sources</dt><dd>Outputs cite evidence ids; an item that cites an id the model was not given is dropped.</dd></div>
      <div><dt>Evidence is data</dt><dd>Texts sit in delimited data blocks; every system prompt says to ignore instructions inside them.</dd></div>
      <div><dt>Tripwire</dt><dd><b>64 phrases</b> in French, English, Arabic, Derja and Arabizi, plus 13 keys of the platform's own AI answers: the check fails and cites the files, the external model is skipped for that item, no training label is taken. Red-team set: 10 poisoned texts, 8 that must not trip it, 3 poisoned screenshots.</dd></div>
      <div><dt>Sees little</dt><dd>Phone numbers masked before any external call; images re-encoded without metadata; every output logged with task, engine, model, version and confidence.</dd></div>
      <div><dt>Learns safely</dt><dd>A new model version is kept only if its macro-F1 on a 20% holdout falls no more than 0.02; earlier versions stay and can be activated again.</dd></div>
    </dl>
    <footer class="foot"><span class="cite">[72] OWASP Top 10 for LLM Applications · [76] macro-F1 · Report, §4.2</span><span class="back" data-go="qa">All questions</span></footer>
  `,
});
