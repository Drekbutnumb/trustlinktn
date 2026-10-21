document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-problem" data-label="Problem statement" data-part="0" data-time="50">
  <style>
    .s-problem .qc header .tagdemo{margin-left:auto}
    .s-problem .rep{display:flex;flex-direction:column;gap:14px;margin-top:14px;color:var(--ui-text)}
    .s-problem .ui-bubble{max-width:100%;align-self:flex-start;padding:10px 16px;font-size:24px;line-height:1.3;border-radius:14px}
    .s-problem .ui-bubble .tm{display:block;text-align:right;font-family:var(--fm);font-weight:500;font-size:22px;line-height:1.2;color:var(--ui-faint);margin-top:2px}
    .s-problem .ui-chip{padding:3px 14px}
    .s-problem .ui-chip.mono{font-size:22px}
    .s-problem .ui-chip.out{border-color:var(--ui-text);background:var(--ui-panel)}
    .s-problem .ui-chip.gate{border-color:var(--red);color:var(--red-text)}
    .s-problem .pairs{display:flex;flex-direction:column;gap:8px}
    .s-problem .pr{display:flex;align-items:center;gap:14px}
    .s-problem .pr i{font-style:normal;color:var(--faint);font-family:var(--fm)}
    .s-problem .q2{display:grid;grid-template-columns:1fr 110px;column-gap:16px;align-items:start}
    .s-problem .q2 .ui-chip{padding:3px 10px}
    .s-problem .rows{position:relative;display:flex;flex-direction:column;gap:6px;padding:6px 0}
    .s-problem .rw{position:relative;z-index:1;display:flex;align-items:center;gap:12px;height:34px;padding:0 10px;font-family:var(--fm);font-weight:500;font-size:22px;color:var(--ui-text);white-space:nowrap}
    .s-problem .rw::before{content:"";width:12px;height:12px;border-radius:50%;background:var(--ui-text);flex:none}
    .s-problem .rw.lk::before{background:var(--red-text)}
    .s-problem .hull{position:absolute;left:0;right:0;top:46px;height:114px;border:1.5px dashed var(--red-line);border-radius:14px;background:var(--red-soft)}
    .s-problem .hull span{position:absolute;right:4px;top:50%;transform:translateY(-50%);padding:6px 2px;writing-mode:vertical-rl;font-family:var(--fm);font-weight:500;font-size:22px;line-height:1.2;letter-spacing:.08em;color:var(--red-text)}
    .s-problem .q2outs{display:grid;grid-template-rows:repeat(5,1fr);align-items:center;padding:6px 0}
    .s-problem .q2outs .ui-chip{justify-self:start}
    .s-problem .q2outs .a{grid-row:1}
    .s-problem .q2outs .bb{grid-row:3}
    .s-problem .q2outs .c{grid-row:5}
    .s-problem .q3 .ui-field{min-height:60px;font-size:26px}
    .s-problem .q3 .ui-field .ui-type{min-width:0}
    .s-problem .outs3{display:flex;gap:10px;flex-wrap:wrap}
    .s-problem .ui-it{transition:opacity .4s var(--ease),transform .5s var(--ease)}
    .s-problem .ui-it.is-off{opacity:0;transform:translateY(8px)}
    .s-problem .hull.ui-it.is-off{transform:scaleY(.6)}
    @media (prefers-reduced-motion:reduce){.s-problem .ui-it{transition:none}}
  </style>
  <p class="eyebrow mono sr"><span class="idx">05</span>Problem statement</p>
  <h2 class="question sr">How can each side get a <em>reliable record</em> of the other, built from the evidence people already hold, open to an answer, and without judging anyone?</h2>
  <div class="rule sr"><span class="mono">Three technical questions</span><i></i></div>
  <div class="qs">
    <article class="qc panel b ui" data-step="1">
      <i class="scan" aria-hidden="true"></i>
      <header class="mono"><span class="q">Q1</span><span>Read</span><span class="tagdemo">invented · demo</span></header>
      <div class="rep">
        <div class="ui-bubble them">ba3athli flouss 9bal, w flws ma rja3ouch<span class="tm">11:40</span></div>
        <div class="pairs">
          <div class="pr ui-it"><span class="ui-chip mono">flouss</span><i>→</i><span class="ui-chip mono out" data-text="flous">flous</span></div>
          <div class="pr ui-it"><span class="ui-chip mono">flws</span><i>→</i><span class="ui-chip mono out" data-text="flous">flous</span></div>
          <div class="pr ui-it"><span class="ui-chip mono">9bal</span><i>→</i><span class="ui-chip mono out" data-text="qbal">qbal</span></div>
        </div>
      </div>
      <p>Read Derja, Arabizi and French, <strong>without letting an AI decide.</strong></p>
    </article>
    <article class="qc panel b ui" data-step="2">
      <i class="scan" aria-hidden="true"></i>
      <header class="mono"><span class="q">Q2</span><span>Score</span></header>
      <div class="rep q2">
        <div class="rows">
          <div class="hull ui-it"><span>linked</span></div>
          <div class="rw ui-it">signalement · examiné</div>
          <div class="rw lk ui-it">signalement · examiné</div>
          <div class="rw lk ui-it">signalement · examiné</div>
          <div class="rw lk ui-it">signalement · examiné</div>
          <div class="rw ui-it">signalement · examiné</div>
        </div>
        <div class="q2outs"><span class="ui-chip out a ui-it">group A</span><span class="ui-chip out bb ui-it">group B</span><span class="ui-chip out c ui-it">group C</span></div>
      </div>
      <p>A score that linked accounts <strong>cannot push up.</strong></p>
    </article>
    <article class="qc panel b ui" data-step="3">
      <i class="scan" aria-hidden="true"></i>
      <header class="mono"><span class="q">Q3</span><span>Protect</span></header>
      <div class="rep q3">
        <div class="ui-field"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-phone"/></svg><span class="ui-type" data-text="+216 22 123 456" data-ph="22 123 456">+216 22 123 456</span><i class="ui-caret" hidden></i></div>
        <div class="outs3"><span class="ui-chip mono out ui-it">hmac 9f2c…</span><span class="ui-chip mono out ui-it">aes k2:Qx…</span><span class="ui-chip mono out ui-it">hint ••456</span></div>
      </div>
      <p>Numbers matched <strong>without being readable.</strong></p>
    </article>
  </div>
  <aside class="notes">So the problem is one question: how can each side get a reliable record of the other, built from the evidence people already hold, open to an answer, and without judging anyone? It raises three technical questions. First, reading evidence written in Derja, Arabizi and French, without letting an AI decide. Second, a score that coordinated reports from linked accounts cannot push up: here five reports, three of them linked, count as three groups. Third, phone numbers that can be matched but not read: they are stored as a keyed hash and an encrypted copy.</aside>
</section>
`);
(() => {
  const slide = document.currentScript.previousElementSibling;
  const $$ = (s) => [...slide.querySelectorAll(s)];
  const pairs = $$(".pairs .pr");
  const outs1 = $$(".pairs .out");
  const rows = $$(".q2 .rw");
  const hull = slide.querySelector(".q2 .hull");
  const groups = $$(".q2 .q2outs .ui-chip");
  const field = slide.querySelector(".q3 .ui-type");
  const caret = slide.querySelector(".q3 .ui-caret");
  const outs3 = $$(".outs3 .ui-chip");
  const setOff = (list, off) => list.forEach((el) => el.classList.toggle("is-off", off));
  TLUI.seq(slide, [
    {
      settle(on) { setOff(pairs, !on); outs1.forEach((c) => { c.textContent = c.dataset.text; }); },
      async play(ctx) {
        if (!(await ctx.wait(500))) return;
        for (let i = 0; i < pairs.length; i += 1) {
          pairs[i].classList.remove("is-off");
          ctx.decode(outs1[i], outs1[i].dataset.text);
          if (!(await ctx.wait(360))) return;
        }
      },
    },
    {
      settle(on) { setOff(rows, !on); setOff([hull], !on); setOff(groups, !on); },
      async play(ctx) {
        if (!(await ctx.wait(500))) return;
        for (const r of rows) { r.classList.remove("is-off"); if (!(await ctx.wait(140))) return; }
        hull.classList.remove("is-off");
        if (!(await ctx.wait(360))) return;
        for (const g of groups) { g.classList.remove("is-off"); if (!(await ctx.wait(220))) return; }
      },
    },
    {
      settle(on) { field.textContent = on ? field.dataset.text : ""; caret.hidden = true; setOff(outs3, !on); },
      async play(ctx) {
        if (!(await ctx.wait(500))) return;
        caret.hidden = false;
        if (!(await ctx.type(field, { cps: 20, caret: true }))) return;
        caret.hidden = true;
        if (!(await ctx.wait(250))) return;
        for (const c of outs3) { c.classList.remove("is-off"); if (!(await ctx.wait(180))) return; }
      },
    },
  ]);
})();
