document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-q" id="q6" data-label="AI errors and injection" data-part="5" data-time="0" data-appendix>
  <style>
    #q6 .qlist.two{margin-top:26px;column-gap:44px}
    #q6 .qlist.two li{grid-template-columns:60px 1fr;gap:20px;align-items:start;padding:24px 0;font-size:25px;line-height:1.34;transition:opacity .6s var(--ease),transform 1s var(--ease)}
    #q6 .qlist.two li .ico{width:60px;height:60px;border-radius:16px}
    #q6 .qlist.two li .ico svg{width:32px;height:32px}
    #q6 .qlist.two li p{font-size:25px;line-height:1.34;color:var(--soft)}
    #q6 .qlist.two li .mono{display:block;font-size:22px;margin-bottom:4px;color:var(--red-text)}
    #q6 .strip{display:grid;grid-template-columns:repeat(3,1fr);gap:22px;margin-top:26px}
    #q6 .strip>div{display:flex;align-items:center;gap:22px;padding:20px 28px;border:1px solid var(--ui-line);border-radius:18px;background:var(--ui-panel);box-shadow:var(--ui-shadow)}
    #q6 .strip b{flex:none;font-family:var(--fd);font-weight:600;font-size:56px;line-height:1;letter-spacing:-.03em;color:var(--ui-text);min-width:92px}
    #q6 .strip b.w{font-size:38px;letter-spacing:-.02em}
    #q6 .strip span{font-family:var(--fm);font-weight:500;font-size:22px;line-height:1.3;color:var(--ui-muted)}
    #q6 .strip .red b{color:var(--red-text)}
  </style>
  <p class="eyebrow mono sr"><span class="idx">Q6</span>Appendix · AI safety</p>
  <h2 class="sr" data-vt="q6">AI errors and prompt injection?</h2>
  <ul class="qlist two">
    <li class="b" data-step="1"><span class="ico"><svg><use href="#i-lock"/></svg></span><p><span class="mono">Never decides</span>No AI code sets an outcome or a sanction. A guarantee test checks it.</p></li>
    <li class="b" data-step="1"><span class="ico"><svg><use href="#i-spark"/></svg></span><p><span class="mono">One public effect</span>A fast-track to Revue finale, weight 0, until a moderator confirms.</p></li>
    <li class="b" data-step="2"><span class="ico"><svg><use href="#i-link"/></svg></span><p><span class="mono">Cites its sources</span>Outputs cite evidence ids; an id the model was not given is dropped.</p></li>
    <li class="b" data-step="2"><span class="ico"><svg><use href="#i-doc"/></svg></span><p><span class="mono">Evidence is data</span>Texts sit in delimited data blocks. A tripwire of 64 phrases flags instructions: that item skips the external AI and trains nothing.</p></li>
    <li class="b" data-step="3"><span class="ico"><svg><use href="#i-eye"/></svg></span><p><span class="mono">Sees little</span>Numbers masked before any external call; images re-encoded without metadata.</p></li>
    <li class="b" data-step="3"><span class="ico"><svg><use href="#i-cpu"/></svg></span><p><span class="mono">Learns safely</span>A new model version is kept only if its macro-F1 falls no more than 0.02. Rollback exists.</p></li>
  </ul>
  <div class="strip ui b" data-step="4">
    <div><b data-fx="count" data-to="64">64</b><span>tripwire phrases</span></div>
    <div><b class="w">dropped</b><span>ids not given</span></div>
    <div class="red"><b class="w">≤ 0.02</b><span>macro-F1 drop keeps a model</span></div>
  </div>
  <button type="button" class="backlink mono" data-go="qa"><svg class="li"><use href="#i-back"/></svg>All questions</button>
  <aside class="notes">The AI cannot cause a decision, so its errors stay small. No AI code sets an outcome or a sanction, and a test checks this. Its only public effect is a fast-track with weight zero. Every output cites evidence ids, and an output that cites an id it was not given is dropped. For prompt injection, all user text and OCR text are wrapped as data, and the prompt tells the model to ignore instructions inside. A tripwire of sixty-four phrases in French, English, Arabic, Derja and Arabizi, plus thirteen keys of our own AI answers, looks for text written to steer the AI. When it fires, the moderator sees it as a fact, the external AI is not asked about that item, and no training label is taken from it. A red-team test set checks these three effects. Phone numbers are masked before any external call, and a new model version is used only if its score drops by no more than 0.02.</aside>
</section>
`);
