document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-q" id="q5" data-label="A wrong claim" data-part="5" data-time="0" data-appendix>
  <style>
    #q5 .path{margin-top:40px;gap:50px}
    #q5 .path li{height:334px;display:flex;flex-direction:column;padding:26px 26px 24px;transition:opacity .6s var(--ease),transform 1s var(--ease),border-color .6s var(--ease)}
    #q5 .path li.now{border-color:var(--red-line)}
    #q5 .path li .top{display:flex;align-items:center;justify-content:space-between}
    #q5 .path li .ico{width:56px;height:56px;border-radius:15px}
    #q5 .path li .ico svg{width:30px;height:30px}
    #q5 .path li .st{font-size:22px;color:var(--faint);transition:color .4s}
    #q5 .path li.now .st{color:var(--red-text)}
    #q5 .path h3{font-size:30px;margin-top:20px;line-height:1.15}
    #q5 .path p{font-size:24px;line-height:1.38;margin-top:8px}
    #q5 .path .foot2{margin-top:auto;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
    #q5 .path .ui-chip{font-size:22px;padding:4px 14px}
    #q5 .path .ui-chip svg{stroke:var(--red-text)}
    #q5 .path li.hot .ui-chip{color:var(--red-text);border-color:var(--red-line)}
    #q5 .wtr{display:grid;grid-template-columns:1fr 1fr;gap:26px;margin-top:34px}
    #q5 .wtr>div{display:flex;flex-direction:column;gap:16px;padding:22px 28px 24px;border:1px solid var(--ui-line);border-radius:20px;background:var(--ui-panel);box-shadow:var(--ui-shadow)}
    #q5 .wtr .row{display:flex;align-items:center;gap:14px}
    #q5 .wtr .ui-btn{flex:none;height:56px;font-size:24px}
    #q5 .wtr .ui-btn svg{width:24px;height:24px;margin:0;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
    #q5 .wtr p{font-family:var(--fd);font-weight:500;font-size:29px;line-height:1.28;letter-spacing:-.01em;color:var(--ui-text)}
    #q5 .wtr p span{color:var(--ui-muted)}
  </style>
  <p class="eyebrow mono sr"><span class="idx">Q5</span>Appendix · Fairness</p>
  <h2 class="sr" data-vt="q5">What if a claim is wrong?</h2>
  <ol class="path ui">
    <li class="b" data-step="1"><div class="top"><span class="ico"><svg><use href="#i-reply"/></svg></span><span class="st mono">01</span></div><h3>The store answers</h3><p>With its own proof. 3 turns, 10 days each.</p><div class="foot2"><span class="ui-chip mono">Réponse 1/3 · 10 j</span></div></li>
    <li class="b" data-step="2"><div class="top"><span class="ico"><svg><use href="#i-doc"/></svg></span><span class="st mono">02</span></div><h3>The outcome is a fact</h3><p>“Answered with contradicting evidence”, with a written reason.</p><div class="foot2"><span class="ui-chip"><svg><use href="#i-doc"/></svg>written reason</span></div></li>
    <li class="b" data-step="3"><div class="top"><span class="ico"><svg><use href="#i-appeal"/></svg></span><span class="st mono">03</span></div><h3>An appeal</h3><p>Once, within 7 days, to another moderator.</p><div class="foot2"><span class="ui-chip mono"><svg><use href="#i-appeal"/></svg>7 j</span></div></li>
    <li class="b hot" data-step="4"><div class="top"><span class="ico"><svg><use href="#i-flag"/></svg></span><span class="st mono">04</span></div><h3>Abuse costs</h3><p>Manipulated evidence: dismissal, a strike, credibility −0.5.</p><div class="foot2"><span class="ui-chip mono">crédibilité −0.5</span></div></li>
  </ol>
  <div class="wtr ui b" data-step="5">
    <div><div class="row"><span class="ui-state" data-state="unverified"><svg><use href="#i-clock"/></svg>Non vérifié</span><span class="ui-chip mono">poids 0</span></div><p>A claim published by the checks weighs 0 <span>until a moderator's review.</span></p></div>
    <div><div class="row"><span class="ui-btn outline"><svg><use href="#i-lock"/></svg>Retirer</span></div><p>“Retirer” makes it private again, <span>with a reason sent to both sides.</span></p></div>
  </div>
  <button type="button" class="backlink mono" data-go="qa"><svg class="li"><use href="#i-back"/></svg>All questions</button>
  <aside class="notes">First, the store answers with its own proof, in up to three turns of ten days each. A moderator can then record a factual outcome such as answered with contradicting evidence, always with a written reason. Either side can appeal once within seven days, and a different moderator decides. If the evidence was manipulated, the claim is dismissed and the claimant gets a strike and loses credibility. And a claim published automatically weighs nothing until a moderator reviews it; the moderator can pull it back to private.</aside>
</section>
`);
