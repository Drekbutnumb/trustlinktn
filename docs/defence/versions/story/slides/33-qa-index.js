Deck.slide({
  id: "qa",
  class: "s-qa",
  title: "Questions · index",
  part: "Appendix · Questions",
  time: 0,
  notes: `This is the index of prepared answers, kept out of the main talk. Click a question to open its answer, or press Q from any slide to come back here. Each answer has a link back to this index, and the arrow keys move through the answers in order.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Q&amp;A</span>Appendix · answers to likely questions</p>
    <h2>Which question?</h2>
    <div class="qgrid fill">
      <button type="button" class="qt" data-go="q1"><span>Q1</span><b>What stops fake or coordinated claims?</b></button>
      <button type="button" class="qt" data-go="q2"><span>Q2</span><b>Why would stores join?</b></button>
      <button type="button" class="qt" data-go="q3"><span>Q3</span><b>Defamation and privacy, Law 2004-63?</b></button>
      <button type="button" class="qt" data-go="q4"><span>Q4</span><b>How is this different from a Facebook group?</b></button>
      <button type="button" class="qt" data-go="q5"><span>Q5</span><b>What if a claim is wrong?</b></button>
      <button type="button" class="qt" data-go="q6"><span>Q6</span><b>AI errors and prompt injection?</b></button>
      <button type="button" class="qt" data-go="q7"><span>Q7</span><b>Scalability and deployment?</b></button>
      <button type="button" class="qt" data-go="q8"><span>Q8</span><b>Security?</b></button>
      <button type="button" class="qt" data-go="q9"><span>Q9</span><b>Why this stack?</b></button>
      <button type="button" class="qt" data-go="q10"><span>Q10</span><b>Testing strategy in detail?</b></button>
      <button type="button" class="qt" data-go="q11"><span>Q11</span><b>The data model?</b></button>
      <button type="button" class="qt" data-go="q12"><span>Q12</span><b>What does the platform measure about itself?</b></button>
      <button type="button" class="qt" data-go="q13"><span>Q13</span><b>Business model ideas?</b></button>
    </div>
    <button type="button" class="back" data-go="end">Thank you slide</button>
  `,
});
