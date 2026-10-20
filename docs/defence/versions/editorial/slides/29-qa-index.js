(() => {
  const qs = [
    ["q1", "What stops fake or coordinated claims?"],
    ["q2", "Why would stores join?"],
    ["q3", "Defamation and privacy, Law 2004-63?"],
    ["q4", "How is this different from a Facebook group?"],
    ["q5", "What if a claim is wrong?"],
    ["q6", "AI errors and prompt injection?"],
    ["q7", "Scalability and deployment?"],
    ["q8", "Security?"],
    ["q9", "Business model ideas?"],
    ["q10", "Why this stack?"],
    ["q11", "Testing strategy in detail?"],
    ["q12", "The data model?"],
    ["q13", "The edit signs, at other settings?"],
    ["q14", "What does the platform measure about itself?"],
    ["q15", "CI, production images and a phone without network?"],
  ];
  const grid = qs.map((q, i) => `<button type="button" class="qt" data-go="${q[0]}" data-build="1" data-build-delay="${200 + i * 45}"><span class="k">Q${i + 1}</span><span>${q[1]}</span></button>`).join("");

  Deck.slide({
    id: "qa",
    class: "s-qa",
    title: "Q&A index",
    part: "Appendix",
    time: 0,
    notes: `This is the index of prepared answers, kept out of the main talk. Click a question to open its answer; each answer has a link back to this index, and the arrow keys move through the answers in order. I use them only when the jury asks, so the talk stays within twenty minutes.`,
    html: String.raw`
      <header class="mast"><span><b class="n">Q&amp;A</b>Appendix</span><span class="brand">TrustLink<b>TN</b></span></header>
      <h2 class="head">Answers to <em>likely questions</em>.</h2>
      <div class="qgrid fill">${grid}</div>
      <p class="src"><span>Same facts as the talk and the report, in short form</span><span>Click a question · Esc or G: overview</span></p>
    `,
  });
})();
