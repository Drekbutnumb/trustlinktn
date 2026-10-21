document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-qa ui" data-label="Q&amp;A index" data-part="5" data-time="0" data-appendix>
  <style>
    .s-qa .qgrid{gap:16px;margin-top:34px}
    .s-qa .qt{position:relative;height:194px;padding:20px 22px;gap:12px;border:1px solid var(--ui-line);border-radius:20px;background:var(--ui-panel)}
    .s-qa .qt .ui-chip{align-self:flex-start;letter-spacing:0;padding:3px 14px}
    .s-qa .qt .qg{position:absolute;right:20px;top:20px;width:34px;height:34px;fill:none;stroke:var(--ui-muted);stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;transition:stroke .3s}
    .s-qa .qt b{font:600 28px/1.18 var(--fd);letter-spacing:-.02em;color:var(--ui-text)}
    .s-qa .qt b .nb{font:inherit;color:inherit;letter-spacing:inherit;white-space:nowrap}
    .s-qa .qt:hover,.s-qa .qt:focus-visible{border-color:var(--red);background:var(--ui-panel);box-shadow:0 0 0 6px rgba(231,0,19,.16);transform:translateY(-3px)}
    .s-qa .qt:hover .qg,.s-qa .qt:focus-visible .qg{stroke:var(--red-text)}
    .s-qa.enter .qt{animation:uiin .6s var(--ease) both;animation-delay:calc(300ms + var(--i) * 45ms)}
    .s-qa .q25-hint{position:absolute;left:120px;top:940px;display:flex;align-items:center;gap:12px;font-size:22px;color:var(--faint);white-space:nowrap}
    .s-qa .q25-hint .ui-kbd{color:var(--ui-text)}
    .s-qa .q25-hint i{font-style:normal;margin:0 8px;color:var(--hair2)}
    @media (prefers-reduced-motion:reduce){
      .s-qa.enter .qt{animation:fade .4s linear both;animation-delay:0ms}
    }
  </style>
  <p class="eyebrow mono sr"><span class="idx">Q&amp;A</span>Appendix</p>
  <h2 class="sr">Answers to likely questions.</h2>
  <div class="qgrid">
    <button type="button" class="qt" style="--i:0" data-go="q1"><span class="ui-chip red mono">Q1</span><svg class="qg"><use href="#i-shield"/></svg><b data-vt="q1">What stops fake or coordinated claims?</b></button>
    <button type="button" class="qt" style="--i:1" data-go="q2"><span class="ui-chip red mono">Q2</span><svg class="qg"><use href="#i-store"/></svg><b data-vt="q2">Why would stores join?</b></button>
    <button type="button" class="qt" style="--i:2" data-go="q3"><span class="ui-chip red mono">Q3</span><svg class="qg"><use href="#i-lock"/></svg><b data-vt="q3">Defamation and privacy, <span class="nb">Law 2004-63?</span></b></button>
    <button type="button" class="qt" style="--i:3" data-go="q4"><span class="ui-chip red mono">Q4</span><svg class="qg"><use href="#i-users"/></svg><b data-vt="q4">How is this different from a Facebook group?</b></button>
    <button type="button" class="qt" style="--i:4" data-go="q5"><span class="ui-chip red mono">Q5</span><svg class="qg"><use href="#i-appeal"/></svg><b data-vt="q5">What if a claim is wrong?</b></button>
    <button type="button" class="qt" style="--i:5" data-go="q6"><span class="ui-chip red mono">Q6</span><svg class="qg"><use href="#i-spark"/></svg><b data-vt="q6">AI errors and prompt injection?</b></button>
    <button type="button" class="qt" style="--i:6" data-go="q7"><span class="ui-chip red mono">Q7</span><svg class="qg"><use href="#i-server"/></svg><b data-vt="q7">Scalability and deployment?</b></button>
    <button type="button" class="qt" style="--i:7" data-go="q8"><span class="ui-chip red mono">Q8</span><svg class="qg"><use href="#i-key"/></svg><b data-vt="q8">Security?</b></button>
    <button type="button" class="qt" style="--i:8" data-go="q9"><span class="ui-chip red mono">Q9</span><svg class="qg"><use href="#i-cash"/></svg><b data-vt="q9">Business model ideas?</b></button>
    <button type="button" class="qt" style="--i:9" data-go="q10"><span class="ui-chip red mono">Q10</span><svg class="qg"><use href="#i-cpu"/></svg><b data-vt="q10">Why this stack?</b></button>
    <button type="button" class="qt" style="--i:10" data-go="q11"><span class="ui-chip red mono">Q11</span><svg class="qg"><use href="#i-check"/></svg><b data-vt="q11">Testing strategy in detail?</b></button>
    <button type="button" class="qt" style="--i:11" data-go="q12"><span class="ui-chip red mono">Q12</span><svg class="qg"><use href="#i-grid"/></svg><b data-vt="q12">The data model?</b></button>
    <button type="button" class="qt" style="--i:12" data-go="q13"><span class="ui-chip red mono">Q13</span><svg class="qg"><use href="#i-photo"/></svg><b data-vt="q13">How well do the evidence checks work?</b></button>
    <button type="button" class="qt" style="--i:13" data-go="q14"><span class="ui-chip red mono">Q14</span><svg class="qg"><use href="#i-eye"/></svg><b data-vt="q14">What does the platform measure about itself?</b></button>
    <button type="button" class="qt" style="--i:14" data-go="q15"><span class="ui-chip red mono">Q15</span><svg class="qg"><use href="#i-scale"/></svg><b data-vt="q15">Scale, CI and a phone without network?</b></button>
  </div>
  <p class="q25-hint mono"><span class="ui-kbd">Q</span>comes back here from any slide<i>·</i><span class="ui-kbd">←</span><span class="ui-kbd">→</span>move through the answers</p>
  <button type="button" class="backlink mono" data-go="end"><svg class="li"><use href="#i-back"/></svg>Thank you slide</button>
  <aside class="notes">This is the index of prepared answers, kept out of the main talk. Click a question to open its answer, or press Q from any slide to come back here. Each answer has a link back to this index, and the arrow keys move through the answers in order. I use them only when the jury asks, so the talk stays within twenty minutes.</aside>
</section>
`);
