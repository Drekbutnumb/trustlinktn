document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-rules" data-label="Eight rules" data-part="1" data-time="50">
  <style>
    .s-rules .rules{margin-top:34px;gap:24px}
    .s-rules .rl{height:322px;padding:20px 24px 20px}
    .s-rules .rl header .ico{width:42px;height:42px}
    .s-rules .rl h3{font-size:30px;line-height:1.08;margin-top:10px;white-space:nowrap}
    .s-rules .rl .by{padding:5px 12px}
    .s-rules .px{--t:3.6s;position:relative;height:132px;margin:12px 0 12px;padding:10px 12px;display:flex;flex-direction:column;justify-content:center;gap:8px;border:1px solid var(--ui-line);border-radius:16px;background:var(--ui-bg);color:var(--ui-text);font-size:22px;line-height:1.3;overflow:hidden}
    .s-rules .px .ui-btn.sm{height:46px;padding:0 16px;font-size:22px;align-self:flex-start}
    .s-rules .px .ui-chip{font-size:22px;padding:3px 12px}
    .s-rules .px svg{fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
    .s-rules .ui-live{animation-duration:var(--t);animation-iteration-count:infinite;animation-timing-function:var(--ease-io)}

    .s-rules .r1 .tl1{display:flex;align-items:center;gap:12px}
    .s-rules .r1 .ui-proof{width:92px;height:46px;border-radius:10px}
    .s-rules .r1 .ui-proof .pn{left:6px;top:50%;margin-top:-15px;padding:0 8px;font-size:22px;line-height:1.3}
    .s-rules .r1 .ui-proof svg{position:absolute;right:10px;top:50%;width:26px;height:26px;margin-top:-13px;stroke:var(--ui-faint)}
    .s-rules .r1 .slot{font-size:22px;color:var(--ui-faint)}
    .s-rules .r1 .ui-proof.ui-live{animation-name:s7tile}
    .s-rules .r1 .ui-btn.ui-live{animation-name:s7btn}
    @keyframes s7tile{0%,34%{opacity:1;transform:none}40%,56%{opacity:0;transform:scale(.7)}66%,100%{opacity:1;transform:none}}
    @keyframes s7btn{0%,34%{background:var(--red);color:#fff;border-color:var(--red)}40%,70%{background:var(--ui-panel2);color:var(--ui-faint);border-color:transparent}80%,100%{background:var(--red);color:#fff;border-color:var(--red)}}

    .s-rules .r2 .ui-refusal{font-size:22px;gap:8px;line-height:1.3}
    .s-rules .r2 .ui-refusal svg{width:24px;height:24px;margin-top:3px}
    .s-rules .r2 .ui-badword{padding:0 8px;font-size:22px;animation-name:s7bad}
    @keyframes s7bad{0%,10%{background:transparent;transform:none}18%{background:var(--ui-red-bg);transform:scale(1.08)}30%,100%{background:transparent;transform:none}}

    .s-rules .r3 .ln{display:flex;align-items:center;gap:12px}
    .s-rules .r3 .ui-avatar{width:44px;height:44px;border-radius:50%;font-size:22px}
    .s-rules .r3 .ln b{font-size:26px;font-weight:600;white-space:nowrap}
    .s-rules .r3 .ui-chip.mono{padding:3px 10px}
    .s-rules .r3 .ui-chip svg{width:22px;height:22px}
    .s-rules .r3 .pips{display:flex;gap:5px;margin-left:auto}
    .s-rules .r3 .pips i{width:12px;height:8px;border-radius:4px;background:var(--ui-line-hi)}
    .s-rules .r3 .pips i.ui-live{animation-name:s7pip;animation-delay:calc(var(--k) * 600ms);animation-fill-mode:both}
    @keyframes s7pip{0%,18%{background:var(--ui-line-hi)}24%,80%{background:var(--red)}90%,100%{background:var(--ui-line-hi)}}
    .s-rules .r3 .pips i.on{background:var(--red)}

    .s-rules .r4 .row{display:flex;align-items:center;gap:12px;padding:3px 12px;border:1px solid var(--ui-line-hi);border-radius:16px;line-height:1.25}
    .s-rules .r4 .row svg{flex:none;width:26px;height:26px}
    .s-rules .r4 .row.ui-live{animation-name:s7row}
    .s-rules .r4 .row+.row.ui-live{animation-delay:calc(var(--t) * .5)}
    @keyframes s7row{0%,10%{border-color:var(--ui-line-hi);color:var(--ui-text)}20%,44%{border-color:var(--red);color:var(--red-text)}56%,100%{border-color:var(--ui-line-hi);color:var(--ui-text)}}

    .s-rules .r5 .l1{display:flex;align-items:center;gap:10px}
    .s-rules .r5 .ui-state{font-size:22px;padding:3px 12px}
    .s-rules .r5 .ui-state svg{width:22px;height:22px}
    .s-rules .r5 .l2{display:flex;gap:10px}
    .s-rules .r5 .ui-btn.primary.ui-live{animation-name:s7ring}
    @keyframes s7ring{0%,40%{box-shadow:0 0 0 0 rgba(231,0,19,0)}52%,70%{box-shadow:0 0 0 4px var(--ui-bg),0 0 0 7px var(--red)}84%,100%{box-shadow:0 0 0 0 rgba(231,0,19,0)}}

    .s-rules .r6 .ui-btn.ui-live{animation-name:s7unlock}
    .s-rules .r6 .ui-btn svg{width:22px;height:22px}
    .s-rules .r6 .ui-btn .lk{animation-name:s7lk}
    @keyframes s7unlock{0%,34%{background:var(--ui-ink);color:var(--ui-on-ink);border-color:var(--ui-ink)}40%,66%{background:var(--ui-panel2);color:var(--ui-faint);border-color:transparent}76%,100%{background:var(--ui-ink);color:var(--ui-on-ink);border-color:var(--ui-ink)}}
    @keyframes s7lk{0%,34%{opacity:0;width:0;margin-right:-12px}40%,66%{opacity:1;width:22px;margin-right:0}76%,100%{opacity:0;width:0;margin-right:-12px}}
    .s-rules .r6 .ui-chip.ui-live{animation-name:s7chip}
    @keyframes s7chip{0%,34%{border-color:var(--red);color:var(--red-text)}40%,52%{border-color:var(--ui-line-hi);color:var(--ui-muted)}62%,100%{border-color:var(--red);color:var(--red-text)}}

    .s-rules .r7 .ui-field{min-height:52px;padding:0 14px;font-size:22px;gap:10px}
    .s-rules .r7 .ui-field svg{width:24px;height:24px}
    .s-rules .r7 .out{display:flex;align-items:center;gap:10px;font-family:var(--fm);font-weight:500;font-size:22px;color:var(--ui-muted)}
    .s-rules .r7 .out .ui-chip{font-family:var(--fm);font-weight:500;border-color:var(--ui-text)}

    .s-rules .r8 .l1{display:flex;align-items:center;gap:16px}
    .s-rules .r8 .sx{position:relative;font-family:var(--fm);font-weight:500;font-size:28px;color:var(--ui-muted);padding:0 6px}
    .s-rules .r8 .sx::after{content:"";position:absolute;left:-6px;right:-6px;top:52%;height:4px;border-radius:2px;background:var(--red);transform-origin:left;transform:rotate(-8deg)}
    .s-rules .r8 .sx.ui-live::after{animation:s7strike var(--t) var(--ease-io) infinite}
    @keyframes s7strike{0%,34%{transform:rotate(-8deg) scaleX(1)}40%,50%{transform:rotate(-8deg) scaleX(0)}66%,100%{transform:rotate(-8deg) scaleX(1)}}
    .s-rules .r8 .ui-tierbar i{height:12px}
    .s-rules .r8 .ui-tierbar i.cur{background:var(--red)}
    .s-rules .r8 .cap{font-size:22px;color:var(--ui-faint)}

    @media (prefers-reduced-motion:reduce){.s-rules .ui-live,.s-rules .ui-live::after{animation:none!important}}
  </style>
  <p class="eyebrow mono sr"><span class="idx">07</span>Principles</p>
  <h2 class="sr">Eight rules, enforced in the code.</h2>
  <div class="rules ui">
    <article class="rl panel b" data-step="1" style="--c:0"><i class="scan" aria-hidden="true"></i><header><span class="mono r">R1</span><span class="ico"><svg><use href="#i-photo"/></svg></span></header><h3>Evidence is mandatory</h3>
      <div class="px r1"><div class="tl1"><span class="ui-proof ui-live" style="--t:3.6s"><span class="pn">P1</span><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-photo"/></svg></span></div><span class="ui-btn primary sm ui-live" style="--t:3.6s">Envoyer la réclamation</span></div>
      <span class="by mono">claim_min_photos</span></article>
    <article class="rl panel b" data-step="1" style="--c:1"><i class="scan" aria-hidden="true"></i><header><span class="mono r">R2</span><span class="ico"><svg><use href="#i-text"/></svg></span></header><h3>Facts, never labels</h3>
      <div class="px r2"><div class="ui-refusal"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-warn"/></svg><span>Pas de numéro ni d'étiquette ici : <span class="ui-badword ui-live" style="--t:3.9s">na9ab</span></span></div><span class="ui-btn off sm">Poser la question</span></div>
      <span class="by mono">label_words</span></article>
    <article class="rl panel b" data-step="1" style="--c:2"><i class="scan" aria-hidden="true"></i><header><span class="mono r">R3</span><span class="ico"><svg><use href="#i-reply"/></svg></span></header><h3>Controlled threads</h3>
      <div class="px r3"><div class="ln"><b>Chic Store</b><span class="ui-chip"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-lock"/></svg>immuable</span></div><div class="ln"><span class="ui-chip mono">Réponse 1/3 · 10 j</span><span class="pips"><i class="on"></i><i class="ui-live" style="--k:1"></i><i class="ui-live" style="--k:2"></i></span></div></div>
      <span class="by mono">PostgreSQL triggers</span></article>
    <article class="rl panel b" data-step="1" style="--c:3"><i class="scan" aria-hidden="true"></i><header><span class="mono r">R4</span><span class="ico"><svg><use href="#i-eye"/></svg></span></header><h3>Public vs private</h3>
      <div class="px r4"><div class="row ui-live" style="--t:4s"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-eye"/></svg>boutique · litige public</div><div class="row ui-live" style="--t:4s"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-lock"/></svg>personne · consultation seulement</div></div>
      <span class="by mono">public_disputes</span></article>
    <article class="rl panel b" data-step="2" style="--c:0"><i class="scan" aria-hidden="true"></i><header><span class="mono r">R5</span><span class="ico"><svg><use href="#i-spark"/></svg></span></header><h3>The AI assists</h3>
      <div class="px r5"><div class="l1"><span class="ui-state" data-state="final"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-spark"/></svg>Revue finale</span><span class="ui-chip mono">poids 0</span></div><div class="l2"><span class="ui-btn primary sm ui-live" style="--t:3.8s">Confirmer</span><span class="ui-btn outline sm">Retirer</span></div></div>
      <span class="by mono">router risk levels</span></article>
    <article class="rl panel b" data-step="2" style="--c:1"><i class="scan" aria-hidden="true"></i><header><span class="mono r">R6</span><span class="ico"><svg><use href="#i-scale"/></svg></span></header><h3>Two-sided</h3>
      <div class="px r6"><span class="ui-chip hot ui-live" style="--t:4s;align-self:flex-start"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-shield"/></svg>Vérifiée</span><span class="ui-btn ink sm ui-live" style="--t:4s"><svg class="lk ui-live" style="--t:4s" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-lock"/></svg>Vérifier cet acheteur</span></div>
      <span class="by mono">has_verified_store</span></article>
    <article class="rl panel b" data-step="2" style="--c:2"><i class="scan" aria-hidden="true"></i><header><span class="mono r">R7</span><span class="ico"><svg><use href="#i-lock"/></svg></span></header><h3>Protected data</h3>
      <div class="px r7"><div class="ui-field"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-phone"/></svg>+216 •• ••• 456</div><div class="out">→<span class="ui-chip" data-text="hmac 9f2c…">hmac 9f2c…</span></div></div>
      <span class="by mono">evidence visibility</span></article>
    <article class="rl panel b" data-step="2" style="--c:3"><i class="scan" aria-hidden="true"></i><header><span class="mono r">R8</span><span class="ico"><svg><use href="#i-key"/></svg></span></header><h3>An internal score</h3>
      <div class="px r8"><div class="l1"><span class="ui-tier hot" data-tier="corroborated">Corroborés</span><span class="sx ui-live" style="--t:3.8s">S = ••</span></div><div class="ui-tierbar"><i></i><i></i><i></i><i></i><i></i><i></i><i class="cur"></i><i></i></div></div>
      <span class="by mono">a test on every route</span></article>
  </div>
  <aside class="notes">Eight rules guide the whole product, and each one is enforced in the code, not only in the screens. Evidence is mandatory: a database trigger refuses an entry without a file. Facts, never labels: label words are refused everywhere. Threads are controlled: entries cannot be edited and claims cannot be deleted. Disputes against stores and delivery companies are public; people stay private. The AI assists and never decides. The platform is two-sided, but only verified stores report buyers. Personal data is protected. And the score stays internal. Each rule has its own guarantee test.</aside>
</section>
`);
(() => {
  const slide = document.currentScript.previousElementSibling;
  const chip = slide.querySelector(".r7 .ui-chip");
  const FINAL = "hmac 9f2c…";
  let live = null;
  function stop() {
    if (live) TLUI.cancel(live);
    live = null;
    chip.textContent = FINAL;
  }
  function start() {
    stop();
    if (TLUI.reduced()) return;
    live = TLUI.token();
    const t = live;
    const id = setInterval(() => { TLUI.decode(chip, FINAL, { tok: t, ms: 700 }); }, 3600);
    t.stops.push(() => clearInterval(id));
  }
  slide.addEventListener("tl:step", (e) => { if (e.detail && e.detail.entered) start(); });
  slide.addEventListener("tl:leave", stop);
  slide.addEventListener("tl:final", stop);
})();
