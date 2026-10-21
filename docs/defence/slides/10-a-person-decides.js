document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-dev s-mod" data-label="A person decides" data-part="1" data-time="50">
  <style>
    .s-mod .pcol{width:700px}
    .s-mod h2{width:700px;max-width:700px}
    .s-mod .calls{margin-top:46px;gap:28px}
    .s-mod .calls p{font-size:28px;line-height:1.35}
    .s-mod .calls li.ui-it{transition:opacity .45s var(--ease),transform .55s var(--ease)}
    .s-mod .car{position:absolute;left:0;top:0;width:0;height:0;overflow:hidden}
    .s-mod .m10{transition:opacity .6s var(--ease);font-size:26px;line-height:1.3}
    .s-mod.dimmed .m10{opacity:.3}
    .s-mod .m10 .ui-modal-h{padding:18px 30px 14px;font-size:34px}
    .s-mod .m10 .ui-modal-b{padding:18px 30px;gap:12px}
    .s-mod .m10 .ui-modal-f{padding:14px 30px 18px}
    .s-mod .m10 .intro{font-size:26px;line-height:1.3;color:var(--ui-text)}
    .s-mod .m10 .tgt{padding:14px 18px;border:1px solid var(--ui-line);border-radius:16px;background:var(--ui-input)}
    .s-mod .m10 .ui-check-s{font-size:22px;margin-top:2px}
    .s-mod .m10 .warn9{font-size:22px;line-height:1.3;color:var(--ui-muted);margin-top:6px}
    .s-mod .m10 .cls{display:flex;align-items:center;gap:16px;font-size:24px;font-weight:600}
    .s-mod .m10 .cls span{flex:1}
    .s-mod .m10 .cls .ui-field{flex:none;width:330px;min-height:54px;font-family:var(--fs);font-weight:500;font-size:24px;justify-content:space-between}
    .s-mod .m10 .cls .ui-field svg{width:22px;height:22px}
    .s-mod .m10 .nh{display:flex;align-items:center;gap:14px;font-size:24px}
    .s-mod .m10 .nh b{font-weight:600}
    .s-mod .m10 .nh .ui-eyebrow{font-size:22px}
    .s-mod .m10 .note .ui-chips{margin:8px 0}
    .s-mod .m10 .ui-textarea{padding:12px 18px 36px;font-size:22px;min-height:84px}
    .s-mod .m10 .ui-textarea .ui-type{white-space:normal}
    .s-mod .m10 .ui-textarea .ui-count{bottom:6px}
    .s-mod .m10 .info{display:flex;flex-direction:column;gap:6px;padding:12px 16px;border-radius:14px;background:var(--ui-panel2);font-size:22px;line-height:1.3;color:var(--ui-muted)}
    .s-mod .m10 .info .red9{font-weight:400;color:var(--ui-text);transition:color .4s}
    .s-mod .m10 .info .red9.hot{color:var(--red-text);font-weight:600}
    .s-mod .m10 .ui-toast{bottom:26px;left:30px;right:auto}
    .s-mod .m10 .ui-btn.primary.off{background:var(--ui-panel2);color:var(--ui-faint);border-color:transparent}
    .s-mod .ui-chip{transition:background-color .3s,color .3s,border-color .3s}
    .s-mod .inset10{z-index:5;box-shadow:0 0 0 1px var(--hair2),0 40px 90px rgba(0,0,0,.5);transition:opacity .6s var(--ease),transform .8s var(--ease)}
    .s-mod .inset10:not(.show){opacity:0;transform:translateY(30px)}
    .s-mod .inset10 .ui-page{padding:12px 16px;display:flex;flex-direction:column;gap:6px;font-size:22px;line-height:1.25}
    .s-mod .inset10 .ui-bar{height:50px}
    .s-mod .inset10 .hd{display:flex;align-items:center;gap:12px}
    .s-mod .inset10 .hd .live{flex:none}
    .s-mod .inset10 .keys{display:flex;flex-wrap:wrap;gap:4px 18px;font-size:22px;color:var(--ui-muted)}
    .s-mod .inset10 .keys span{display:inline-flex;align-items:center;gap:8px;white-space:nowrap}
    .s-mod .inset10 .who9{font-family:var(--fm);font-weight:500;font-size:22px;color:var(--ui-muted);padding-top:4px}
    .s-mod .inset10 .ui-bubble{max-width:96%;padding:5px 14px;font-size:22px;line-height:1.25;border-radius:14px}
    .s-mod .inset10 .ui-bubble.them{border-left-width:3px}
    .s-mod .inset10 .ui-ocr{margin:0 4px}
    .s-mod .inset10 .ui-ocr::before{inset:-3px -6px}
    .s-mod .inset10 .ui-ocr.fill{color:transparent}
    .s-mod .inset10 .tg9{margin-left:14px;font-family:var(--fm);font-weight:500;font-size:22px;color:var(--red-text)}
    .s-mod .inset10 .pub{display:flex;align-items:center;gap:12px;margin-top:auto}
    .s-mod .inset10 .pub .ui-btn{height:52px;font-size:22px;padding:0 20px;transition:box-shadow .4s,background-color .3s}
    .s-mod .inset10 .pub .ui-btn.ring{box-shadow:0 0 0 4px var(--ui-bg),0 0 0 7px var(--red)}
    .s-mod .cap10{position:absolute;left:1100px;top:960px;width:700px;text-align:right;font-size:22px;color:var(--faint);white-space:nowrap;opacity:0;transition:opacity .5s .3s}
    .s-mod .cap10.show{opacity:1}
    @media (prefers-reduced-motion:reduce){.s-mod .inset10,.s-mod .m10,.s-mod .calls li.ui-it{transition:none}}
  </style>
  <div class="pcol">
    <p class="eyebrow mono sr"><span class="idx">10</span>Moderation</p>
    <h2 class="sr">A person decides, on what the evidence shows.</h2>
    <ol class="calls">
      <li class="ui-it"><span class="n mono">1</span><div><h3>The target must be in the evidence</h3><p>Without the tick, the API refuses.</p></div></li>
      <li class="ui-it"><span class="n mono">2</span><div><h3>Every decision has a reason</h3><p>A change goes through an appeal.</p></div></li>
      <li class="ui-it"><span class="n mono">3</span><div><h3>Masks are checked before publishing</h3><p>Solid boxes, no metadata. The original never changes.</p></div></li>
    </ol>
  </div>
  <i class="car" data-step="1"></i><i class="car" data-step="2"></i><i class="car" data-step="3"></i>
  <div class="ui-modal ui m10 sr" data-check-ignore style="--x:920px;--y:112px;--w:880px;--h:838px">
    <div class="ui-modal-h">Approuver la réclamation<span class="x">×</span></div>
    <div class="ui-modal-b">
      <p class="intro">Vérifiez que la cible signalée apparaît dans les preuves avant d'approuver.</p>
      <div class="tgt"><div class="ui-check on" id="s10chk"><span class="box"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-check"/></svg></span><div><div class="ui-check-l">La cible signalée apparaît dans les preuves</div><div class="ui-check-s">facebook: @electro.bizerte.demo</div><p class="warn9">Les vérifications ne l'ont pas trouvée : regardez chaque preuve avant de cocher.</p></div></div></div>
      <div class="cls"><span>Classer en même temps (facultatif)</span><div class="ui-field">Garder le type actuel<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></div></div>
      <div class="note"><div class="nh"><b>Note interne</b><span class="ui-eyebrow">facultatif</span></div><div class="ui-chips"><span class="ui-chip on" id="s10chip">Cible vue</span><span class="ui-chip">Dossier complet</span></div><div class="ui-textarea"><span class="ui-type" id="s10ta" data-ph="Choisissez une raison prête puis modifiez-la, ou écrivez la vôtre." data-text="Cible vue">Cible vue</span><span class="ui-count" id="s10cnt">9/2000</span></div></div>
      <div class="info"><p>Ce qui change : la réclamation devient publique en faits revus, les deux parties sont prévenues, la partie signalée peut ouvrir la réclamation et ses preuves, le délai de réponse commence.</p><p class="red9 hot" id="s10red">Cette décision ne s'annule pas ici : un changement passe par un recours.</p></div>
    </div>
    <div class="ui-modal-f"><span class="ui-btn ghost">Annuler</span><span class="ui-btn primary" id="s10ok">Approuver</span></div>
    <span class="ui-toast err" id="s10toast">422 · confirm_target</span>
  </div>
  <div class="ui-browser ui inset10 show" style="--x:1280px;--y:420px;--w:520px;--h:520px">
    <div class="ui-bar"><span class="lights"><i></i><i></i><i></i></span><span class="ui-url">Preuves à masquer</span><span class="tagdemo mono">staff</span></div>
    <div class="ui-page">
      <div class="hd"><i class="live"></i><span class="ui-eyebrow">3 zones · 3 à décider</span></div>
      <div class="keys"><span><span class="ui-kbd">N</span>zone suivante</span><span><span class="ui-kbd">C</span>Masquer</span><span><span class="ui-kbd">X</span>Laisser visible</span></div>
      <div class="who9">bijoux.lina.demo · en ligne</div>
      <div class="ui-bubble them">Bonjour, le bracelet doré est dispo ?</div>
      <div class="ui-bubble me">Oui 39 DT, plaqué or, ne noircit pas</div>
      <div class="ui-bubble them">Mon numéro :<span class="ui-ocr on fill" id="s10o1">26 510 105</span><span class="tg9">Numéro</span></div>
      <div class="ui-bubble me">Envoyé, paiement à la livraison</div>
      <div class="ui-bubble them">WhatsApp :<span class="ui-ocr on fill" id="s10o2">58 730 412</span><span class="tg9">Numéro</span></div>
      <div class="pub"><span class="ui-btn primary ring" id="s10pub">Publier la copie masquée<span class="ui-kbd" style="margin-left:4px">P</span></span></div>
    </div>
  </div>
  <p class="cap10 mono show">copie publique · boîtes pleines · sans métadonnées</p>
  <aside class="notes">A person makes every decision. Watch the button: without the tick, the API answers confirm_target and nothing is published. When a moderator approves a claim, the system asks one question: does the reported target appear in the evidence? Without this tick, the API refuses the approval. This matters, because after approval the reported side sees the original files, so a wrong number must never expose a stranger. Every decision has a written reason, and a change goes through an appeal to another moderator. Before a file goes public, the moderator checks the proposed masks. The published copy has solid boxes and no metadata, and the original never changes.</aside>
</section>
`);
(() => {
  const slide = document.currentScript.previousElementSibling;
  const $ = (s) => slide.querySelector(s);
  const lis = [...slide.querySelectorAll(".calls li")];
  const chk = $("#s10chk");
  const ok = $("#s10ok");
  const toast = $("#s10toast");
  const chip = $("#s10chip");
  const ta = $("#s10ta");
  const cnt = $("#s10cnt");
  const red = $("#s10red");
  const inset = $(".inset10");
  const cap = $(".cap10");
  const o1 = $("#s10o1");
  const o2 = $("#s10o2");
  const pub = $("#s10pub");
  const box = $(".m10 .ui-check .box");
  const level = (L, hot) => lis.forEach((li, i) => { li.classList.toggle("is-off", i >= L); li.classList.toggle("now", !!hot && i === L - 1); });
  const view3 = (on) => {
    inset.classList.toggle("show", on);
    cap.classList.toggle("show", on);
    slide.classList.toggle("dimmed", on);
  };
  TLUI.seq(slide, [
    {
      settle(on) {
        level(on ? 1 : 0, on);
        chk.classList.toggle("on", on);
        ok.classList.toggle("off", !on);
        ok.classList.remove("hover", "press");
        toast.classList.remove("show");
      },
      async play(ctx) {
        level(1, true);
        const cur = ctx.cursor();
        cur.jump({ x: 1500, y: 1010 }).show();
        if (!(await cur.to(ok, 900))) return;
        ok.classList.add("press");
        if (!(await cur.click())) return;
        ok.classList.remove("press");
        toast.classList.add("show");
        if (!(await ctx.wait(1500))) return;
        toast.classList.remove("show");
        if (!(await cur.to(box, 800))) return;
        if (!(await cur.click())) return;
        chk.classList.add("on");
        ok.classList.remove("off");
        if (!(await ctx.wait(500))) return;
        cur.hide();
      },
    },
    {
      settle(on) {
        level(on ? 2 : 1, on);
        chip.classList.toggle("on", on);
        ta.textContent = on ? "Cible vue" : "";
        cnt.textContent = on ? "9/2000" : "0/2000";
        red.classList.toggle("hot", on);
      },
      async play(ctx) {
        level(2, true);
        const cur = ctx.cursor();
        cur.jump(box).show();
        if (!(await cur.to(chip, 800))) return;
        if (!(await cur.click())) return;
        chip.classList.add("on");
        if (!(await ctx.type(ta, { cps: 16 }))) return;
        cnt.textContent = "9/2000";
        red.classList.add("hot");
        if (!(await ctx.wait(700))) return;
        cur.hide();
      },
    },
    {
      settle(on) {
        level(on ? 3 : 2, !on);
        view3(on);
        [o1, o2].forEach((o) => o.classList.toggle("fill", on));
        pub.classList.toggle("ring", on);
      },
      async play(ctx) {
        level(3, true);
        view3(true);
        [o1, o2].forEach((o) => o.classList.remove("fill"));
        pub.classList.remove("ring");
        if (!(await ctx.wait(900))) return;
        o1.classList.add("fill");
        if (!(await ctx.wait(300))) return;
        o2.classList.add("fill");
        if (!(await ctx.wait(500))) return;
        pub.classList.add("ring");
        await ctx.wait(600);
      },
    },
  ]);
})();
