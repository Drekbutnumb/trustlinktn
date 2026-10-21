document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-title ui" data-label="Title" data-part="0" data-time="45" data-chrome="bare">
  <style>
    .s-title{padding:0}
    .s-title .deckline{position:absolute;left:120px;top:52px;font-size:22px;color:var(--faint);white-space:nowrap}
    .s-title .deckline .sep{color:var(--hair2);margin:0 12px}
    .s-title .ui-browser.wide{--ds:.985;--dy:0px}
    .s-title .ui-bar .ttl{color:var(--ui-faint);margin-left:6px}
    .s-title .ui-nav{gap:22px;padding-right:338px}
    .s-title .ui-nav .sp{flex:1}
    .s-title .hero{position:absolute;left:60px;top:0;width:660px;height:100%}
    .s-title .hero>*{position:absolute;left:0}
    .s-title .hero .ui-eyebrow{top:150px;display:flex;align-items:center;gap:10px;color:var(--ui-text);font-weight:600;letter-spacing:.16em;white-space:nowrap}
    .s-title .hero .ui-eyebrow .live{margin-right:6px}
    .s-title .hero .ui-eyebrow .plat{display:inline-block;min-width:150px}
    .s-title h1{top:192px;width:660px;font-family:var(--fd);font-weight:700;font-size:57px;line-height:1.08;letter-spacing:-.035em;color:var(--ui-text);white-space:nowrap}
    .s-title h1 em{position:relative;font-style:normal;display:inline-block}
    .s-title h1 em::after{content:"";position:absolute;left:0;right:0;bottom:-1px;height:6px;border-radius:3px;background:var(--red);transform-origin:left}
    .s-title.enter h1 em:first-of-type::after{animation:under .7s var(--ease) both 900ms}
    .s-title.enter h1 em:last-of-type::after{animation:under .7s var(--ease) both 1150ms}
    .s-title .derja{top:348px;height:80px;display:flex;align-items:center;gap:26px;white-space:nowrap}
    .s-title .stamp{display:inline-block;padding:2px 18px 4px;border:3px solid var(--red-text);border-radius:12px;color:var(--red-text);font-family:var(--fa);font-weight:600;font-size:40px;line-height:1.35;direction:rtl;transform:rotate(-3deg);transform-origin:center}
    .s-title.enter .stamp{animation:stampr .8s var(--ease) both 1300ms}
    @keyframes stampr{from{opacity:0;transform:rotate(0deg) scale(.9)}}
    .s-title .latin{font-size:28px;color:var(--ui-muted)}
    .s-title .ui-seg{top:444px}
    .s-title .scanbox{top:528px;width:660px}
    .s-title .scanbox .ui-type{min-width:0}
    .s-title .scanbox b{color:var(--red-text);font-weight:500}
    .s-title .hero .ui-help{top:650px;white-space:nowrap}
    .s-title .acct{top:698px;width:660px;font-size:24px;line-height:1.4;color:var(--ui-muted)}
    .s-title .acct .cta{color:var(--ui-text);font-weight:600;border-bottom:2px solid var(--red);white-space:nowrap}
    .s-title .ui-console{--x:740px;--y:136px;--w:690px;--h:748px}
    .s-title .ui-row p{line-height:1.25}
    .s-title .swap{display:grid;flex:none}
    .s-title .swap>*{grid-area:1/1}
    .s-title .credits{opacity:0;visibility:hidden;transition:opacity .3s,visibility 0s .3s}
    .s-title .credits .ui-row{padding:9px 0;opacity:0;transform:translateY(8px);transition:opacity .3s var(--ease) calc(var(--i,0) * 90ms),transform .45s var(--ease) calc(var(--i,0) * 90ms)}
    .s-title .product{transition:opacity .3s,visibility 0s .3s}
    .s-title .product .ui-row{transition:opacity .3s var(--ease) calc(var(--i,0) * 60ms)}
    .s-title .is-credits .product,.s-title.full .product{opacity:0;visibility:hidden}
    .s-title .is-credits .product .ui-row{opacity:0}
    .s-title .is-credits .credits,.s-title.full .credits{opacity:1;visibility:visible;transition:opacity .3s,visibility 0s}
    .s-title .is-credits .credits .ui-row,.s-title.full .credits .ui-row{opacity:1;transform:none}
    .s-title .credits .ui-row .ui-eyebrow{font-size:22px;letter-spacing:.14em}
    .s-title .credits .ui-row b{font-size:28px}
    .s-title .cband{display:grid;grid-template-columns:130px 1fr;column-gap:22px;align-items:start;margin-top:auto;padding-top:14px;border-top:1px solid var(--ui-line)}
    .s-title .cband .ui-radar{width:130px;height:130px}
    .s-title .cband .ui-radar-l{white-space:normal;line-height:1.2;letter-spacing:.1em}
    .s-title .cband .ui-log>span{padding-left:22px;text-indent:-22px}
    .s-title .cband .ui-log>span::before{width:22px}
    .s-title .cband .ui-radar .d1{left:62%;top:30%}
    .s-title .cband .ui-radar .d2{left:34%;top:68%}
    .s-title .cband .ui-radar .d3{left:72%;top:72%}
    .s-title .cband .ui-log{padding-top:4px}
    .s-title .ui-phone{--pw:380px;--x:1512px;--y:207px;--dy:80px;box-shadow:0 0 0 1px var(--hair2),-30px 30px 80px rgba(0,0,0,.45)}
    .s-title .ui-body{padding:4px 12px 12px;gap:10px}
    .s-title .apph{display:flex;align-items:center;gap:10px;white-space:nowrap}
    .s-title .apph b{font-family:var(--fd);font-weight:700;font-size:28px;letter-spacing:-.02em}
    .s-title .applogo{display:grid;place-items:center;width:44px;height:44px;border-radius:50%;border:1px solid var(--ui-line)}
    .s-title .applogo .ui-rings{width:34px;height:22px}
    .s-title .apph .ui-btn{margin-left:auto;padding:0 12px}
    .s-title .apptabs{display:flex;align-items:center;justify-content:space-between;padding:4px 3px;border:1px solid var(--ui-line);border-radius:999px;background:var(--ui-panel);font-size:22px;font-weight:600;letter-spacing:-.012em;color:var(--ui-muted);white-space:nowrap}
    .s-title .apptabs span{position:relative;padding:6px 6px}
    .s-title .apptabs span.on{color:var(--ui-text)}
    .s-title .apptabs span.on::after{content:"";position:absolute;left:8px;right:8px;bottom:0;height:3px;border-radius:2px;background:var(--red)}
    .s-title .searchcard{display:flex;flex-direction:column;gap:8px;padding:8px;border:1px solid var(--ui-line);border-radius:22px;background:var(--ui-panel)}
    .s-title .searchcard .ui-field{min-height:54px;padding:0 12px;gap:8px;font-size:24px}
    .s-title .searchcard .ui-field svg{width:22px;height:22px}
    .s-title .searchcard .ui-field .ui-type{flex:1;min-width:0;overflow:hidden}
    .s-title .searchcard .paste{display:inline-flex;align-items:center;height:38px;padding:0 10px;border:1px solid var(--ui-line-hi);border-radius:999px;font-family:var(--fs);font-weight:600;font-size:22px;color:var(--ui-text)}
    .s-title .searchcard .vbtn{height:54px;font-size:24px;border-radius:14px}
    .s-title .info{font-size:22px;line-height:1.3;color:var(--ui-muted)}
    .s-title .try{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;font-size:22px;color:var(--ui-muted)}
    .s-title .try .ui-chip{padding:3px 12px;border-color:var(--ui-line)}
    .s-title .ui-body .ui-chips{gap:6px}
    .s-title .ui-body .ui-chips .ui-chip{font-family:var(--fm);font-weight:500;padding:4px 14px}
    .s-title .feed{display:flex;align-items:flex-end;gap:10px}
    .s-title .feed b{flex:1;font-family:var(--fd);font-weight:600;font-size:22px;line-height:1.25;letter-spacing:-.01em}
    .s-title .feed span{flex:none;font-family:var(--fm);font-weight:500;font-size:22px;color:var(--ui-muted);white-space:nowrap}
    .s-title .ui-tabs{padding:0 16px}
    @media (prefers-reduced-motion:reduce){
      .s-title.enter h1 em::after,.s-title.enter .stamp{animation:none}
      .s-title .credits,.s-title .credits .ui-row,.s-title .product,.s-title .product .ui-row{transition:none}
    }
  </style>
  <p class="deckline mono ui-in" style="--d:0ms">Final-year project defence<span class="sep">/</span>Ghazi Slema · Esprit School of Business</p>
  <div class="ui-browser wide ui-in" style="--d:0ms">
    <div class="ui-bar"><span class="lights"><i></i><i></i><i></i></span><span class="ui-url">127.0.0.1:3000</span><span class="tagdemo mono">website</span><span class="ttl">Evidence-backed reporting for Tunisian online commerce</span></div>
    <div class="ui-page">
      <header class="ui-nav ui-in" style="--d:300ms">
        <span class="ui-logo"><svg class="ui-rings" viewBox="0 0 46 30" aria-hidden="true"><circle cx="15" cy="15" r="11"/><circle class="r" cx="31" cy="15" r="11"/></svg>TrustLink<b>TN</b><i class="ui-flag"></i></span>
        <nav class="ui-navpills"><span class="on">Scanner</span><span>Livraison</span><span>Communautés</span><span>Comment on vérifie</span></nav>
        <span class="sp"></span>
        <span class="ui-lang"><span class="on">FR</span><span class="ar">ع</span><span>EN</span></span>
        <span class="ui-theme"><svg><use href="#i-theme"/></svg></span>
      </header>
      <div class="hero">
        <p class="ui-eyebrow ui-in" style="--d:450ms"><i class="live"></i><span>EN DIRECT ·</span><span class="plat" data-text="FACEBOOK">FACEBOOK</span></p>
        <h1 class="ui-in" style="--d:500ms" data-check-ignore>Vérifiez avant de <em>payer</em>.<br>Vérifiez avant d’<em>expédier</em>.</h1>
        <div class="derja ui-in" style="--d:1250ms"><span class="stamp" lang="ar">ثبّت قبل ما تحصل</span><span class="latin">Thabet 9bal ma tohsel.</span></div>
        <div class="ui-seg ui-in" style="--d:1500ms"><span class="on">Je suis acheteur</span><span>Je suis une boutique</span></div>
        <div class="ui-scan scanbox ui-in" data-step="1" style="--d:1500ms"><div class="in"><span class="ui-type" data-vt="brand" data-text="TrustLinkTN">TrustLink<b>TN</b></span><i class="ui-caret" hidden></i><span class="keys"><span class="ui-kbd">Ctrl</span>+<span class="ui-kbd">V</span></span></div><span class="ui-btn primary scanbtn">Scanner<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg></span></div>
        <p class="ui-help ui-in" style="--d:1600ms">Boutiques : sans inscription · Numéros : compte vérifié par code SMS</p>
        <p class="acct ui-in" style="--d:1700ms">Scanner une boutique : gratuit, sans compte. Un compte (30 s) sert à vérifier un numéro, signaler avec preuves et suivre vos commandes. <span class="cta">Créer un compte →</span></p>
      </div>
      <aside class="ui-console is-credits ui-in" style="--d:1700ms">
        <div class="ui-console-h"><span class="dots"><i></i><i></i><i></i></span>Console de scan<span class="ui-clock">09:00:00</span></div>
        <div class="swap">
          <div class="ui-rows product">
            <div class="ui-row ui-in" style="--i:0;--d:1850ms"><span class="ico"><svg><use href="#i-shield"/></svg></span><div><b>Signalements vérifiés</b><p>Seules les réclamations examinées par un modérateur comptent, avec leurs preuves.</p></div></div>
            <div class="ui-row ui-in" style="--i:1;--d:1950ms"><span class="ico"><svg><use href="#i-link"/></svg></span><div><b>Identité liée</b><p>Numéro du chat, numéro sur le colis, ancienne page : la même boutique sous plusieurs noms.</p></div></div>
            <div class="ui-row ui-in" style="--i:2;--d:2050ms"><span class="ico"><svg><use href="#i-photo"/></svg></span><div><b>Photos réutilisées</b><p>Photos déjà vues sur d'autres boutiques ou copiées d'un vendeur vérifié.</p></div></div>
            <div class="ui-row ui-in" style="--i:3;--d:2150ms"><span class="ico"><svg><use href="#i-chat"/></svg></span><div><b>Réponses et résolutions</b><p>La boutique a-t-elle répondu ? Le litige a-t-il été réglé ?</p></div></div>
          </div>
          <div class="ui-rows credits">
            <div class="ui-row" style="--i:0"><span class="ico"><svg><use href="#i-users"/></svg></span><div><span class="ui-eyebrow">Présenté par</span><b>Ghazi Slema</b><p>Bachelor's degree in Business Information Systems</p></div></div>
            <div class="ui-row" style="--i:1"><span class="ico"><svg><use href="#i-book"/></svg></span><div><span class="ui-eyebrow">School</span><b>Esprit School of Business</b><p>Final-year project defence</p></div></div>
            <div class="ui-row" style="--i:2"><span class="ico"><svg><use href="#i-store"/></svg></span><div><span class="ui-eyebrow">Host company</span><b><span class="ph">[Company]</span></b><p>Supervisors <span class="ph">[Name]</span> and <span class="ph">[Name]</span></p></div></div>
            <div class="ui-row" style="--i:3"><span class="ico"><svg><use href="#i-clock"/></svg></span><div><span class="ui-eyebrow">Academic year</span><b><span class="ph">[2026/2027]</span></b></div></div>
          </div>
        </div>
        <div class="cband" data-step="2">
          <div><div class="ui-radar"><i class="ui-sweep spin"></i><i class="c"></i><i class="d d1"></i><i class="d d2 red"></i><i class="d d3"></i></div><p class="ui-radar-l">Rapport prêt</p></div>
          <div class="ui-log"><span class="on">scan #0001 · 09:00:03</span><span class="on">Plateforme et identifiant reconnus</span><span class="on">Identité résolue : numéros liés, anciens noms</span><span class="on">IA : preuves lues, photos comparées</span><span class="on">Rapport prêt</span></div>
        </div>
      </aside>
    </div>
  </div>
  <div class="ui-phone ui-in" style="--d:1900ms">
    <div class="ui-screen">
      <div class="ui-status"><span>09:00</span><span class="bars"><i></i><i></i><i></i></span></div>
      <div class="ui-body">
        <div class="apph"><b>Accueil</b><span class="applogo"><svg class="ui-rings" viewBox="0 0 46 30" aria-hidden="true"><circle cx="15" cy="15" r="11"/><circle class="r" cx="31" cy="15" r="11"/></svg></span><span class="ui-btn outline sm">Se connecter</span></div>
        <div class="apptabs"><span class="on">Litiges</span><span>Communautés</span><span>Marché</span></div>
        <div class="searchcard"><div class="ui-field"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg><span class="ui-type ptyped" data-text="TrustLinkTN" data-ph="Boutique, numéro, produit…">TrustLinkTN</span><span class="paste">Coller</span></div><span class="ui-btn ink vbtn">Vérifier</span></div>
        <p class="info">Boutiques : Facebook, Instagram, TikTok, Tayara · Numér…</p>
        <p class="try">Essayer : <span class="ui-chip">une boutique</span><span class="ui-chip">un numéro</span><span class="ui-chip">un produit</span></p>
        <p class="ui-eyebrow">Boutiques vérifiées</p>
        <div class="ui-chips"><span class="ui-chip">@chic.store.demo</span><span class="ui-chip">@mode.sfax.demo</span></div>
        <p class="feed"><b>Litiges publics · les plus récents</b><span>12 litiges</span></p>
      </div>
      <div class="ui-tabs"><span class="on"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/></svg>Accueil</span><span><svg><use href="#i-scan"/></svg>Vérifier</span><span><svg><use href="#i-users"/></svg>Communautés</span></div>
    </div>
  </div>
  <aside class="notes">Good morning. My name is Ghazi Slema. I will present TrustLinkTN, my final-year project for the Bachelor's degree in Business Information Systems at Esprit School of Business, carried out at [Company] with my supervisors [Name] and [Name]. What you see is the real landing page of the platform, rebuilt here, with the Android app beside it. TrustLinkTN is a platform for online shopping in Tunisia: a buyer checks a store before paying, a store checks a buyer before shipping, with evidence instead of rumours. The scan box you see is the first thing anyone uses, without an account. We will come back to it.</aside>
</section>
`);
(() => {
  const slide = document.currentScript.previousElementSibling;
  const $ = (s) => slide.querySelector(s);
  const $$ = (s) => [...slide.querySelectorAll(s)];
  const scanType = $(".scanbox .ui-type");
  const caret = $(".scanbox .ui-caret");
  const scanBtn = $(".scanbtn");
  const phoneType = $(".ptyped");
  const vbtn = $(".vbtn");
  const con = $(".ui-console");
  const radarL = $(".ui-radar-l");
  const logEl = $(".ui-log");
  const logs = $$(".ui-log>span");
  const sweep = $(".ui-sweep");
  const dots = [$(".d1"), $(".d2"), $(".d3")];
  const clock = $(".ui-clock");
  const plat = $(".plat");
  const PLATS = ["FACEBOOK", "INSTAGRAM", "TIKTOK", "TAYARA"];
  const two = (n) => String(n).padStart(2, "0");
  const now = () => { const d = new Date(); return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`; };
  let live = null;

  function stop(freeze) {
    if (live) TLUI.cancel(live);
    live = null;
    if (freeze) { clock.textContent = "09:00:00"; plat.textContent = "FACEBOOK"; }
  }

  function start() {
    stop(false);
    if (TLUI.reduced()) { stop(true); return; }
    live = TLUI.token();
    const t = live;
    clock.textContent = now();
    const ci = setInterval(() => { clock.textContent = now(); }, 1000);
    let k = 0;
    const pi = setInterval(() => { k = (k + 1) % PLATS.length; TLUI.decode(plat, PLATS[k], { tok: t }); }, 1600);
    t.stops.push(() => { clearInterval(ci); clearInterval(pi); });
  }

  slide.addEventListener("tl:step", (e) => { if (e.detail && e.detail.entered) start(); });
  slide.addEventListener("tl:leave", () => stop(false));
  slide.addEventListener("tl:final", () => stop(true));

  TLUI.seq(slide, [
    {
      settle(on) {
        scanType.textContent = on ? "TrustLinkTN" : "";
        caret.hidden = true;
        phoneType.textContent = on ? "TrustLinkTN" : "";
        vbtn.classList.toggle("ink", on);
        vbtn.classList.toggle("off", !on);
        scanBtn.classList.remove("hover", "press");
        con.classList.toggle("scanning", on);
        radarL.textContent = on ? "Analyse" : "EN ATTENTE";
        logs[0].classList.toggle("on", on);
        if (on) logs[0].textContent = "scan #0001 · 09:00:03";
      },
      async play(ctx) {
        const cur = ctx.cursor();
        cur.jump({ x: 1180, y: 1000 }).show();
        if (!(await cur.to({ x: 330, y: 721 }, 900))) return;
        if (!(await cur.click())) return;
        caret.hidden = false;
        if (!(await ctx.type(scanType, { cps: 22, caret: true }))) return;
        if (!(await ctx.wait(350))) return;
        if (!(await ctx.type(phoneType, { cps: 22 }))) return;
        vbtn.classList.remove("off");
        vbtn.classList.add("ink");
        if (!(await cur.to(scanBtn, 600))) return;
        scanBtn.classList.add("hover");
        if (!(await ctx.wait(220))) return;
        scanBtn.classList.add("press");
        const ok = await cur.click();
        scanBtn.classList.remove("press");
        if (!ok) return;
        caret.hidden = true;
        scanBtn.classList.remove("hover");
        con.classList.add("scanning");
        radarL.textContent = "Analyse";
        logs[0].textContent = `scan #0001 · ${now()}`;
        logs[0].classList.add("on");
        if (!(await ctx.wait(320))) return;
        cur.hide();
      },
    },
    {
      settle(on) {
        logs.slice(1).forEach((l) => l.classList.toggle("on", on));
        dots.forEach((d) => d.classList.toggle("dim", !on));
        sweep.classList.remove("fast");
        con.classList.toggle("is-credits", on);
        radarL.textContent = on ? "Rapport prêt" : "Analyse";
        if (on) scanType.innerHTML = "TrustLink<b>TN</b>";
        else if (scanType.textContent) scanType.textContent = "TrustLinkTN";
      },
      async play(ctx) {
        sweep.classList.add("fast");
        const ok = await ctx.log(logEl, 4, { every: 520, each: (s, i) => { if (i >= 1 && dots[i - 1]) dots[i - 1].classList.remove("dim"); } });
        sweep.classList.remove("fast");
        if (!ok) return;
        con.classList.add("is-credits");
        radarL.textContent = "Rapport prêt";
        if (!(await ctx.wait(800))) return;
        scanType.innerHTML = "TrustLink<b>TN</b>";
      },
    },
  ]);
})();
