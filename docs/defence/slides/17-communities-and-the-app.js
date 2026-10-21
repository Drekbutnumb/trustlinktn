document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-dev s-app" data-label="Communities and the app" data-part="2" data-time="45">
  <style>
    .s-app .cmp{position:absolute;left:120px;top:290px;width:850px;gap:9px;padding:16px 24px 14px}
    .s-app .cmp .top{gap:12px}
    .s-app .sel{display:inline-flex;align-items:center;gap:12px;height:56px;padding:0 18px;border:1px solid var(--ui-line-hi);border-radius:14px;background:var(--ui-input);font-size:24px;font-weight:700;color:var(--ui-text);white-space:nowrap}
    .s-app .sel svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:2.4;stroke-linecap:round;stroke-linejoin:round}
    .s-app .sel.sm{height:52px;font-size:22px}
    .s-app .cmp .ui-seg{font-size:24px;padding:5px}
    .s-app .cmp .ui-seg span{padding:9px 20px}
    .s-app .cmp .as{font-size:24px;display:flex;align-items:center;justify-content:space-between}
    .s-app .tfield{min-height:60px;padding:8px 18px;border:1px solid var(--ui-line);border-radius:14px;background:var(--ui-input);font-family:var(--fd);font-weight:600;font-size:28px;line-height:1.2;letter-spacing:-.02em;color:var(--ui-text)}
    .s-app .tfield .ui-caret{height:1em;margin-left:2px}
    .s-app .tfield .ui-badword{padding:0 6px;border-radius:7px;font-weight:700;transition:border-color .3s,color .3s,background-color .3s}
    .s-app .tfield .ui-badword.pre{border-color:transparent;color:inherit;font-weight:600}
    .s-app .tarea{padding:10px 18px;min-height:54px;font-size:24px;line-height:1.3;color:var(--ui-faint)}
    .s-app .refw{display:grid;grid-template-rows:1fr;transition:grid-template-rows .4s var(--ease),opacity .4s var(--ease)}
    .s-app .refw>div{min-height:0;overflow:hidden}
    .s-app .refw:not(.open){grid-template-rows:0fr;opacity:0}
    .s-app .cmp .ui-refusal{font-size:26px;line-height:1.26;padding:0}
    .s-app .cmp .ui-refusal b{font-weight:700}
    .s-app .cmp .ui-refusal u b{font-weight:700}
    .s-app .tools{font-size:22px;gap:14px}
    .s-app .tools .tb{display:inline-flex;align-items:center;gap:8px;font-weight:600;color:var(--ui-text);font-size:22px}
    .s-app .tools .tb svg{width:24px;height:24px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
    .s-app .tools .tb.mu{color:var(--ui-muted)}
    .s-app .brow{display:flex;align-items:center;gap:20px;min-height:58px}
    .s-app .brow .ui-btn{flex:none;height:56px;font-size:24px}
    .s-app .brow .ui-toast{position:static;margin-left:auto;display:flex;flex-direction:column;gap:2px;padding:6px 14px;font-size:22px;line-height:1.25;text-align:left}
    .s-app .brow .ui-toast i{font-style:normal;color:var(--ui-muted)}
    .s-app .cmp .ui-foot{font-size:22px;line-height:1.3;margin-top:-4px}
    .s-app .capl{left:120px;top:898px;width:850px;font-size:30px;line-height:1.22}
    .s-app .phones{left:1010px;top:292px;width:790px;gap:20px}
    .s-app .pf{--pw:250px;gap:14px}
    .s-app .pf figcaption{font-size:24px;color:var(--soft);font-weight:600}
    .s-app .capr{left:1010px;right:120px;top:898px;font-size:22px;color:var(--muted);text-align:center;white-space:nowrap}
    .s-app.h1 .capl.b.on{opacity:0}
    .s-app.h2 .phones .b.on,.s-app.h2 .capr.b.on{opacity:0}
    @media (prefers-reduced-motion:reduce){.s-app .refw{transition:none}}
  </style>
  <p class="eyebrow mono sr"><span class="idx">17</span>Communities and the phone app</p>
  <h2 class="sr">Talk about facts, on the web and on the phone.</h2>
  <div class="cmp ui-composer ui sr" style="--d:300ms">
    <div class="top"><span class="sel">Avant d'acheter<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></span><div class="ui-seg"><span class="on">Question</span><span>Discussion</span><span>Litige</span></div></div>
    <p class="as"><span>Vous publiez en tant que <b>@karim</b></span><span class="tagdemo mono">invented · demo</span></p>
    <div class="tfield"><span class="t1" data-text="Page electro.bizerte.demo ">Page electro.bizerte.demo </span><span class="t2 ui-badword" data-text="na9ab">na9ab</span><span class="t3" data-text=", khallast w ma jani chay">, khallast w ma jani chay</span><i class="ui-caret" hidden></i></div>
    <div class="ui-textarea tarea"><span class="hint">Les détails : ce que vous savez déjà, ce que vous hésitez à faire.</span></div>
    <div class="refw open"><div><p class="ui-refusal"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-warn"/></svg><span>Pas de numéro ni d'étiquette ici : <b>na9ab</b>. Un problème avec une boutique se raconte avec des preuves — <u><b>déposez une réclamation avec ce texte</b></u>.</span></p></div></div>
    <div class="tools"><span class="tb"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-photo"/></svg>Photo</span><span class="tb"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-eye"/></svg>Aperçu</span><span class="sel sm">Langue : détectée<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></span><span class="sp"></span><span class="tb">Annuler</span><span class="ui-kbd">Ctrl ↵</span></div>
    <div class="brow"><span class="ui-btn off">Poser la question</span><div class="ui-toast err show"><span>422 · accusation_not_allowed</span><i>suggest: file_claim</i></div></div>
    <p class="ui-foot">Des faits, pas d'étiquettes · ni numéro ni nom · @ pour citer une boutique<br>Il vous reste 20 publications aujourd'hui</p>
  </div>
  <p class="capl b" data-step="1">A label word or a number is refused, <span>with “file a claim” instead.</span></p>
  <div class="phones">
    <figure class="pf b" data-step="2" style="--i:0"><div class="ui-phone inline"><div class="ui-screen"><img class="shot" data-shot="c5-app-market" alt="The Marché in the Android app with the total to give the courier."></div></div><figcaption class="mono">Marché</figcaption></figure>
    <figure class="pf b" data-step="2" style="--i:1"><div class="ui-phone inline"><div class="ui-screen"><img class="shot" data-shot="c5-app-proofs" alt="Mes preuves in the Android app, with Filmer le déballage."></div></div><figcaption class="mono">Mes preuves</figcaption></figure>
    <figure class="pf b" data-step="2" style="--i:2"><div class="ui-phone inline"><div class="ui-screen"><img class="shot" data-shot="c5-app-ar-orders" alt="The orders page in Arabic, laid out from right to left."></div></div><figcaption class="mono">Arabic, right to left</figcaption></figure>
  </div>
  <p class="capr b mono" data-step="3">Android app · Expo SDK 57 · same API, same rules · French, Arabic, English</p>
  <aside class="notes">Communities let members ask before buying, but they never accuse people. Here a member writes a Derja label word about a page. The post is refused, the word is highlighted, and the box offers to file a claim instead, with evidence and a right of reply. Phone numbers are blocked the same way. On the right is the Android app, built with Expo on the same API and the same rules: the Marché, the proof locker with the unboxing recorder, and Arabic from right to left.</aside>
</section>
`);
(() => {
  const slide = document.currentScript.previousElementSibling;
  const $ = (s) => slide.querySelector(s);
  const t1 = $(".t1");
  const t2 = $(".t2");
  const t3 = $(".t3");
  const caret = $(".tfield .ui-caret");
  const refw = $(".refw");
  const toast = $(".ui-toast");
  const parts = [t1, t2, t3];
  const full = parts.map((el) => el.dataset.text);
  TLUI.seq(slide, [
    {
      settle(on) {
        slide.classList.remove("h1", "h2");
        parts.forEach((el, i) => { el.textContent = on ? full[i] : ""; });
        t2.classList.toggle("pre", !on);
        caret.hidden = true;
        refw.classList.toggle("open", on);
        toast.classList.toggle("show", on);
      },
      async play(ctx) {
        slide.classList.add("h1", "h2");
        if (!(await ctx.wait(600))) return;
        caret.hidden = false;
        t2.classList.add("pre");
        if (!(await ctx.type(t1, { cps: 30 }))) return;
        if (!(await ctx.type(t2, { cps: 30 }))) return;
        if (!(await ctx.type(t3, { cps: 30 }))) return;
        if (!(await ctx.wait(350))) return;
        caret.hidden = true;
        t2.classList.remove("pre");
        if (!(await ctx.wait(500))) return;
        refw.classList.add("open");
        slide.classList.remove("h1");
        if (!(await ctx.wait(700))) return;
        toast.classList.add("show");
        if (!(await ctx.wait(1100))) return;
        slide.classList.remove("h2");
      },
    },
    null,
    null,
  ]);
})();
