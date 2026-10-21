document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-dev s-verify" data-label="Vérifier" data-part="2" data-time="55">
  <style>
    .s-verify .pcol.right{left:1100px;width:700px}
    .s-verify h2{max-width:700px}
    .s-verify .calls{gap:24px;margin-top:44px}
    .s-verify .calls p{font-size:28px;line-height:1.35}
    .s-verify .calls li.ui-it{transition:opacity .45s var(--ease),transform .55s var(--ease)}
    .s-verify .car{position:absolute;left:0;top:0;width:0;height:0;overflow:hidden}
    .s-verify .b12{transition:opacity .6s var(--ease);font-size:26px;line-height:1.3}
    .s-verify .b12.dimmed{opacity:.3}
    .s-verify .b12 .ui-page{padding:12px 22px}
    .s-verify .vtop{overflow:hidden;padding:8px 8px 0;margin:-8px -8px 0;max-height:250px;opacity:1;transition:max-height .8s var(--ease-io),opacity .5s var(--ease)}
    .s-verify .vtop.gone{max-height:0;opacity:0}
    .s-verify .ui-scan{height:84px}
    .s-verify .ui-scan .in{padding:0 18px;gap:10px}
    .s-verify .ui-scan .ui-type{font-size:28px}
    .s-verify .ui-scan .in.sel .ui-type{background:var(--red-soft);box-shadow:0 0 0 3px var(--red-soft)}
    .s-verify .ui-scan .scanbtn{font-size:26px;padding:0 24px}
    .s-verify .ui-scan .keys{font-size:22px}
    .s-verify .vlog{margin-top:10px;min-height:86px}
    .s-verify .vtry{margin-top:10px}
    .s-verify .ghostrep{position:absolute;left:22px;right:22px;top:206px;bottom:16px;display:grid;place-items:center;border:1.5px dashed var(--ui-line-hi);border-radius:20px;font-family:var(--fm);font-weight:500;font-size:22px;letter-spacing:.14em;text-transform:uppercase;color:var(--ui-faint);transition:opacity .4s}
    .s-verify .ghostrep.gone{opacity:0}
    .s-verify .ui-report{gap:10px;margin-top:10px}
    .s-verify .ui-decide{gap:8px 16px}
    .s-verify .ui-decide .sent{flex-basis:100%;font-size:24px;line-height:1.3;color:var(--ui-text)}
    .s-verify .ui-decide .close-l{font-size:22px}
    .s-verify .ui-rule{padding:10px 18px;gap:4px}
    .s-verify .ui-rule p{font-size:24px;line-height:1.3}
    .s-verify .ui-timeline{gap:4px}
    .s-verify .ui-timeline div{grid-template-columns:196px 1fr;font-size:23px;line-height:1.25}
    .s-verify .ui-timeline div span{font-size:22px}
    .s-verify .ui-timeline div{transition:color .4s}
    .s-verify .ui-tiles{gap:12px}
    .s-verify .ui-tiles div{padding:10px 16px 12px;transition:border-color .4s}
    .s-verify .ui-tiles b{font-size:46px;line-height:1.15}
    .s-verify .ui-tiles span{font-size:22px;margin-top:6px;line-height:1.2}
    .s-verify .ui-rows2 div{padding:5px 0;transition:opacity .4s}
    .s-verify .ui-rows2 b{font-size:26px}
    .s-verify .ui-rows2 small{font-size:22px;margin-top:0}
    .s-verify .ui-rows2 .l{display:block}
    .s-verify .ui-rows2 .r{font-size:22px}
    .s-verify .ui-rows2 .r i{display:block;font-style:normal;color:var(--ui-muted)}
    .s-verify .ui-rows2 .r u{display:block;color:var(--ui-text);font-weight:600;font-family:var(--fm)}
    .s-verify .ui-rows2 div.hot b{color:var(--red-text)}
    .s-verify .rb{transition:opacity .45s var(--ease),transform .55s var(--ease)}
    .s-verify.focus3 .rb.f12{opacity:.3}
    .s-verify.focus3 .ui-tiles div{border-color:var(--red)}
    .s-verify .pen9 .pen path{stroke-dashoffset:1.01;opacity:0;stroke-width:4}
    .s-verify .pen9.on .pen path{stroke-dashoffset:0;opacity:1;transition:stroke-dashoffset .8s var(--ease-pen),opacity 0s}
    .s-verify .pen-word.pen9{white-space:nowrap}
    .s-verify .pn12{--pw:400px;--x:640px;--y:112px;z-index:5;transition:opacity .7s var(--ease),transform .9s var(--ease);box-shadow:0 0 0 1px var(--hair2),-30px 30px 80px rgba(0,0,0,.5)}
    .s-verify .pn12:not(.show){opacity:0;transform:translateY(70px)}
    .s-verify .pn12 .ui-body{position:relative;z-index:1;gap:10px;padding:2px 18px 14px}
    .s-verify .pn12 .ui-status{position:relative;z-index:1}
    .s-verify .pn12 .ui-chip{font-size:22px;padding:3px 12px}
    .s-verify .pn12 .ui-chip.lk{white-space:normal;line-height:1.2;padding:4px 12px}
    .s-verify .pn12 .ui-chip svg{flex:none}
    .s-verify .pn12 .ui-tier{font-size:24px;align-self:flex-start}
    .s-verify .pn12 .ln{font-size:22px;line-height:1.3;color:var(--ui-muted)}
    .s-verify .pn12 .ui-tiles{grid-template-columns:1fr 1fr;gap:10px}
    .s-verify .pn12 .ui-tiles div{padding:10px 14px 10px;background:var(--ui-panel)}
    .s-verify .pn12 .ui-tiles b{font-size:42px;line-height:1.25}
    .s-verify .pn12 .ui-tiles b.sm{font-size:30px;line-height:1.7}
    .s-verify .pn12 .ui-tiles span{font-size:22px;margin-top:4px;line-height:1.2}
    .s-verify .pn12 .row9{padding:10px 14px;border:1px solid var(--ui-line);border-radius:14px;background:var(--ui-panel)}
    .s-verify .pn12 .row9 b{display:block;font-size:24px;line-height:1.2}
    .s-verify .pn12 .row9 small{display:block;margin-top:2px;font-size:22px;color:var(--ui-muted)}
    .s-verify .pn12 .ui-watermark{opacity:.11}
    .s-verify .pn12 .foot9{font-size:22px;line-height:1.3;color:var(--ui-muted)}
    @media (prefers-reduced-motion:reduce){.s-verify .b12,.s-verify .vtop,.s-verify .pn12,.s-verify .rb,.s-verify .calls li.ui-it{transition:none}}
  </style>
  <i class="car" data-step="1"></i><i class="car" data-step="2"></i><i class="car" data-step="3"></i><i class="car" data-step="4"></i>
  <div class="ui-browser ui b12 dimmed sr" data-check-ignore style="--x:120px;--y:108px;--w:920px;--h:878px">
    <div class="ui-bar"><span class="lights"><i></i><i></i><i></i></span><span class="ui-url">127.0.0.1:3000/check</span><span class="tagdemo mono">demo data</span></div>
    <div class="ui-page">
      <div class="vtop gone">
        <div class="ui-scan"><div class="in"><span class="ui-type" id="s12ty" data-text="tiktok.com/@bestdeals.demo">tiktok.com/@bestdeals.demo</span><i class="ui-caret" hidden></i><span class="keys"><span class="ui-kbd">Ctrl</span>+<span class="ui-kbd">V</span></span></div><span class="ui-btn primary scanbtn" id="s12btn">Scanner<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg></span></div>
        <div class="ui-log vlog" id="s12log"><span class="on">TikTok reconnu</span><span class="on">vous avez collé l'ancien nom @bestdeals.demo</span><span class="on">rapport prêt · faits seulement</span></div>
        <p class="ui-try vtry" id="s12try">Essayer :<span class="ui-chip">boutique signalée (démo)</span><span class="ui-chip">sans signalement</span><span class="ui-chip">un numéro</span></p>
      </div>
      <div class="ghostrep gone" id="s12ghost">en attente</div>
      <div class="ui-report">
        <div class="ui-decide rb ui-it f12 keep" id="s12dec"><span class="v">Vous décidez.</span><span class="ui-tier hot" data-tier="corroborated">Corroborés</span><span class="close-l">Fermer</span><span class="sent">Plusieurs acheteurs indépendants, preuves différentes.</span></div>
        <div class="ui-rule rb ui-it f12"><span class="ui-eyebrow">Règle</span><p>Au moins 2 acheteurs indépendants, avec des preuves différentes, examinés par un modérateur.</p><div class="ui-tierbar"><i></i><i></i><i></i><i></i><i></i><i></i><i class="cur"></i><i></i></div></div>
        <div class="ui-timeline rb ui-it f12"><span class="ui-eyebrow">Chronologie</span><div><span>avril 2026</span>Première fois vue</div><div><span>septembre 2026</span>Premier signalement examiné</div><div><span>septembre 2026</span>Premier litige public</div><div id="s12ren"><span>octobre 2026</span>Changement de nom : @bestdeals.demo → @bestdeals.tn.demo</div></div>
        <div class="ui-tiles rb ui-it"><div><b id="s12n1" data-to="3">3</b><span>signalements examinés</span></div><div><b>0</b><span>sous examen</span></div><div><b>0/3</b><span>réponses de la boutique</span></div><div><b>0</b><span>réglés à l'amiable</span></div></div>
        <div class="ui-rows2 rb ui-it" id="s12rows">
          <div><span class="l"><b>Précommande jamais livrée</b><small>Vérifié par un modérateur</small></span><span class="r"><i>oct. 2026</i><u><em class="pen-word pen9 on">compte et type seulement<svg class="pen" data-pen="under" aria-hidden="true"><path/></svg></em></u></span></div>
          <div><span class="l"><b>Payé, rien reçu</b><small>Vérifié par un modérateur</small></span><span class="r"><i>sept. 2026</i><u><em class="pen-word pen9 on">compte et type seulement<svg class="pen" data-pen="under" aria-hidden="true"><path/></svg></em></u></span></div>
          <div><span class="l"><b>Produit différent</b><small>Vérifié par un modérateur</small></span><span class="r"><i>sept. 2026</i><u>Voir le litige ›</u></span></div>
        </div>
      </div>
    </div>
  </div>
  <div class="pcol right">
    <p class="eyebrow mono sr"><span class="idx">12</span>Vérifier</p>
    <h2 class="sr">Check before paying. Check before shipping.</h2>
    <ol class="calls">
      <li class="ui-it"><span class="n mono">1</span><div><h3>A store, by its link</h3><p>No account. The tier and its rule.</p></div></li>
      <li class="ui-it"><span class="n mono">2</span><div><h3>A rename changes nothing</h3><p>The former handle, the same report.</p></div></li>
      <li class="ui-it"><span class="n mono">3</span><div><h3>Counts, types, months</h3><p>Never who filed, never their evidence.</p></div></li>
      <li class="ui-it"><span class="n mono">4</span><div><h3>A buyer, by a verified store</h3><p>Reviewed claims only, watermarked, logged.</p></div></li>
    </ol>
  </div>
  <div class="ui-phone ui pn12 show">
    <div class="ui-screen">
      <svg class="ui-watermark drift" data-check-ignore aria-hidden="true"><defs><pattern id="wm12" width="320" height="72" patternUnits="userSpaceOnUse" patternTransform="rotate(-18)"><text x="0" y="44">0A3A3435 · @chic.shop</text></pattern></defs><rect width="100%" height="140%" fill="url(#wm12)"/></svg>
      <div class="ui-status"><span>09:00</span><span class="bars"><i></i><i></i><i></i></span></div>
      <div class="ui-body">
        <div class="ui-chips"><span class="ui-chip mono">+216 •••••107</span><span class="ui-chip lk"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-lock"/></svg>Rapport privé · filigrané</span></div>
        <span class="ui-eyebrow">Rapport acheteur</span>
        <span class="ui-tier" data-tier="multiple">Plusieurs signalements</span>
        <p class="ln">signalements examinés seulement · jamais les preuves ni leurs auteurs</p>
        <div class="ui-tiles"><div><b>2</b><span>signalements examinés</span></div><div><b>2</b><span>boutiques différentes</span></div><div><b class="sm">oct. 2026</b><span>dernier mois</span></div><div><b>0</b><span>commandes finies</span></div></div>
        <div class="row9"><b>Colis refusé ou acheteur injoignable</b><small>Sans réponse · oct. 2026</small></div>
        <p class="foot9">Rapport privé : visible par vous seulement, filigrané à votre nom, consultation journalisée.</p>
      </div>
    </div>
  </div>
  <aside class="notes">This is Vérifier, the check before paying. Anyone pastes a store link, without an account. The report shows the tier, here Corroborés, with the rule behind it. The timeline shows the rename, and the old handle gives the same report. Then counts: three reviewed claims, zero answers from the store, and for each claim only its type and its month. Never who filed it, never the evidence. On the other side, a store verified for at least seven days can check a buyer before shipping. It gets reviewed claims only, watermarked with a code and logged, so a leaked screenshot can be traced back.</aside>
</section>
`);
(() => {
  const slide = document.currentScript.previousElementSibling;
  const $ = (s) => slide.querySelector(s);
  const $$ = (s) => [...slide.querySelectorAll(s)];
  const LINK_A = "tiktok.com/@bestdeals.tn.demo";
  const LINK_B = "tiktok.com/@bestdeals.demo";
  const LOG_A = ["TikTok reconnu", "1 ancien nom trouvé", "rapport prêt · faits seulement"];
  const LOG_B = ["TikTok reconnu", "vous avez collé l'ancien nom @bestdeals.demo", "rapport prêt · faits seulement"];
  const lis = $$(".calls li");
  const browser = $(".b12");
  const vtop = $(".vtop");
  const ty = $("#s12ty");
  const caret = $(".ui-scan .ui-caret");
  const inbox = $(".ui-scan .in");
  const btn = $("#s12btn");
  const logEl = $("#s12log");
  const logs = [...logEl.children];
  const tryEl = $("#s12try");
  const ghost = $("#s12ghost");
  const rbs = $$(".rb");
  const n1 = $("#s12n1");
  const ren = $("#s12ren");
  const rows = [...$("#s12rows").children];
  const pens = $$(".pen9");
  const phone = $(".pn12");
  const wm = $(".ui-watermark");
  const level = (L, hot) => lis.forEach((li, i) => { li.classList.toggle("is-off", i >= L); li.classList.toggle("now", !!hot && i === L - 1); });
  const setLog = (arr, on) => { logs.forEach((l, i) => { l.textContent = arr[i]; l.classList.toggle("on", on); }); };

  function state(n) {
    const rep = n >= 1;
    vtop.classList.toggle("gone", n === 1 || n >= 3);
    ghost.classList.toggle("gone", rep);
    rbs.forEach((r) => r.classList.toggle("is-off", !rep));
    tryEl.style.display = rep ? "none" : "";
    caret.hidden = true;
    inbox.classList.remove("sel");
    btn.classList.remove("hover", "press");
    if (n === 0) { ty.dataset.text = LINK_A; ty.textContent = ""; setLog(LOG_A, false); }
    else if (n === 1) { ty.dataset.text = LINK_A; ty.textContent = LINK_A; setLog(LOG_A, true); }
    else { ty.dataset.text = LINK_B; ty.textContent = LINK_B; setLog(LOG_B, true); }
    n1.textContent = rep ? "3" : "0";
    ren.classList.remove("hot");
    slide.classList.toggle("focus3", n === 3);
    rows.forEach((r) => r.classList.toggle("hot", n === 3));
    pens.forEach((p) => p.classList.toggle("on", n >= 3));
    phone.classList.toggle("show", n >= 4);
    wm.classList.toggle("drift", n >= 4);
    browser.classList.toggle("dimmed", n >= 4);
    level(n, n > 0 && n < 4);
  }

  async function runScan(ctx, cur, text, logArr) {
    if (!(await cur.to(ty, 800))) return false;
    if (!(await cur.click())) return false;
    caret.hidden = false;
    inbox.classList.add("sel");
    if (!(await ctx.wait(350))) return false;
    inbox.classList.remove("sel");
    ty.dataset.text = text;
    ty.textContent = "";
    if (!(await ctx.type(ty, { cps: 26, caret: true }))) return false;
    if (!(await ctx.wait(250))) return false;
    if (!(await cur.to(btn, 650))) return false;
    btn.classList.add("hover");
    if (!(await ctx.wait(200))) return false;
    btn.classList.add("press");
    const ok = await cur.click();
    btn.classList.remove("press", "hover");
    if (!ok) return false;
    caret.hidden = true;
    setLog(logArr, false);
    return ctx.log(logEl, 3, { every: 430 });
  }

  TLUI.seq(slide, [
    {
      settle(on) { state(on ? 1 : 0); },
      async play(ctx) {
        level(1, true);
        const cur = ctx.cursor();
        cur.jump({ x: 560, y: 940 }).show();
        if (!(await runScan(ctx, cur, LINK_A, LOG_A))) return;
        cur.hide();
        ghost.classList.add("gone");
        tryEl.style.display = "none";
        for (const r of rbs) {
          r.classList.remove("is-off");
          if (r === rbs[3]) ctx.count(n1, 3, { ms: 800 });
          if (!(await ctx.wait(320))) return;
        }
        if (!(await ctx.wait(500))) return;
        vtop.classList.add("gone");
        await ctx.wait(900);
      },
    },
    {
      settle(on) { state(on ? 2 : 1); },
      async play(ctx) {
        level(2, true);
        tryEl.style.display = "none";
        vtop.classList.remove("gone");
        if (!(await ctx.wait(900))) return;
        const cur = ctx.cursor();
        cur.jump({ x: 560, y: 940 }).show();
        if (!(await runScan(ctx, cur, LINK_B, LOG_B))) return;
        cur.hide();
        ren.classList.add("hot");
        if (!(await ctx.wait(1600))) return;
        ren.classList.remove("hot");
        await ctx.wait(300);
      },
    },
    {
      settle(on) { state(on ? 3 : 2); },
      async play(ctx) {
        level(3, true);
        vtop.classList.add("gone");
        if (!(await ctx.wait(900))) return;
        slide.classList.add("focus3");
        rows.forEach((r) => r.classList.add("hot"));
        if (!(await ctx.wait(500))) return;
        for (const p of pens) {
          p.classList.add("on");
          if (!(await ctx.wait(350))) return;
        }
        await ctx.wait(700);
      },
    },
    {
      settle(on) { state(on ? 4 : 3); },
      async play(ctx) {
        level(4, true);
        slide.classList.remove("focus3");
        rows.forEach((r) => r.classList.remove("hot"));
        browser.classList.add("dimmed");
        phone.classList.add("show");
        wm.classList.remove("drift");
        if (!(await ctx.wait(900))) return;
        wm.classList.add("drift");
        await ctx.wait(500);
      },
    },
  ]);
})();
