document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-end ui" data-label="Thank you" data-part="4" data-time="30" data-chrome="bare">
  <style>
    .s-end .q24-scan{position:absolute;left:120px;top:830px;width:860px}
    .s-end .q24-scan .ui-help{margin-top:12px;white-space:nowrap}
    .s-end .q24-scan .ui-scan .in{gap:6px}
    .s-end .q24-scan .ui-caret{margin-left:0}
    .s-end .q24-scan .ui-type{font-size:25px}
    .s-end .q24-con{--x:1010px;--y:832px;--w:360px;--h:120px;display:grid;grid-template-columns:92px 1fr;column-gap:22px;align-items:center;gap:0 22px;padding:14px 22px}
    .s-end .q24-con .ui-radar{width:92px;height:92px}
    .s-end .q24-con .ui-radar .d1{left:62%;top:30%}
    .s-end .q24-con .ui-radar .d2{left:34%;top:66%}
    .s-end .q24-con .ui-radar .d3{left:70%;top:72%}
    .s-end .q24-con b{display:block;font-size:24px;font-weight:600;line-height:1.2}
    .s-end .q24-con .ui-radar-l{margin-top:4px;text-align:left;letter-spacing:.12em}
    .s-end.enter .q24-con .ui-sweep{animation:spin 2.2s var(--ease-io) .9s 1 both}
    .s-end .ui-phone{--pw:380px;--x:1420px;--y:128px;box-shadow:0 0 0 1px var(--hair2),-30px 30px 80px rgba(0,0,0,.45)}
    .s-end .ui-body{padding:4px 12px 12px;gap:10px}
    .s-end .apph{display:flex;align-items:center;gap:10px;white-space:nowrap}
    .s-end .apph b{font-family:var(--fd);font-weight:700;font-size:28px;letter-spacing:-.02em}
    .s-end .applogo{display:grid;place-items:center;width:44px;height:44px;border-radius:50%;border:1px solid var(--ui-line)}
    .s-end .applogo .ui-rings{width:34px;height:22px}
    .s-end .apph .ui-btn{margin-left:auto;padding:0 12px}
    .s-end .apptabs{display:flex;align-items:center;justify-content:space-between;padding:4px 3px;border:1px solid var(--ui-line);border-radius:999px;background:var(--ui-panel);font-size:22px;font-weight:600;letter-spacing:-.012em;color:var(--ui-muted);white-space:nowrap}
    .s-end .apptabs span{position:relative;padding:6px 6px}
    .s-end .apptabs span.on{color:var(--ui-text)}
    .s-end .apptabs span.on::after{content:"";position:absolute;left:8px;right:8px;bottom:0;height:3px;border-radius:2px;background:var(--red)}
    .s-end .searchcard{display:flex;flex-direction:column;gap:8px;padding:8px;border:1px solid var(--ui-line);border-radius:22px;background:var(--ui-panel)}
    .s-end .searchcard .ui-field{min-height:54px;padding:0 10px;gap:6px;font-size:24px}
    .s-end .searchcard .ui-field svg{width:22px;height:22px}
    .s-end .searchcard .ui-field .ui-type{flex:1;min-width:0;overflow:hidden}
    .s-end .searchcard .ui-field .ui-type:empty::before{font-family:var(--fs);font-size:22px;letter-spacing:-.035em}
    .s-end .searchcard .paste{display:inline-flex;align-items:center;height:38px;padding:0 10px;border:1px solid var(--ui-line-hi);border-radius:999px;font-family:var(--fs);font-weight:600;font-size:22px;color:var(--ui-text)}
    .s-end .searchcard .vbtn{height:54px;font-size:24px;border-radius:14px}
    .s-end .info{font-size:22px;line-height:1.3;color:var(--ui-muted)}
    .s-end .try{display:flex;flex-wrap:wrap;align-items:center;gap:6px 8px;font-size:22px;color:var(--ui-muted)}
    .s-end .try .ui-chip{padding:3px 12px;border-color:var(--ui-line)}
    .s-end .ui-body .ui-chips{gap:6px}
    .s-end .ui-body .ui-chips .ui-chip{font-family:var(--fm);font-weight:500;padding:4px 14px}
    .s-end .feed{display:flex;align-items:flex-end;gap:10px}
    .s-end .feed b{flex:1;font-family:var(--fd);font-weight:600;font-size:22px;line-height:1.25;letter-spacing:-.01em}
    .s-end .feed span{flex:none;font-family:var(--fm);font-weight:500;font-size:22px;color:var(--ui-muted);white-space:nowrap}
    .s-end .ui-tabs{padding:0 16px}
    @media (prefers-reduced-motion:reduce){
      .s-end.enter .q24-con .ui-sweep{animation:none}
    }
  </style>
  <p class="eyebrow mono sr">TrustLinkTN <span class="sep">/</span> Ghazi Slema <span class="sep">/</span> Esprit School of Business</p>
  <h2 class="thanks sr" data-check-ignore>Thank you.</h2>
  <p class="qline sr">Questions are welcome.</p>
  <div class="laser sr" aria-hidden="true"><i class="line"></i><i class="hot"></i><i class="hot pulse"></i></div>
  <div class="endbtns sr">
    <button class="lb" type="button" data-go="qa"><span class="ico"><svg><use href="#i-grid"/></svg></span><span class="lt">Answers to likely questions</span><span class="lu mono">Press Q</span></button>
    <button class="lb" type="button" data-go="demo"><span class="ico"><svg><use href="#i-play"/></svg></span><span class="lt">Back to the live demo</span><span class="lu mono">Slide 21</span></button>
  </div>
  <div class="q24-scan ui-in" style="--d:1300ms">
    <div class="ui-scan"><div class="in"><i class="ui-caret"></i><span class="ui-type" data-ph="Collez un lien ou un numéro"></span><span class="keys"><span class="ui-kbd">Ctrl</span>+<span class="ui-kbd">V</span></span></div><span class="ui-btn primary scanbtn">Scanner<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg></span></div>
    <p class="ui-help">Boutiques : sans inscription · Numéros : compte vérifié par code SMS</p>
  </div>
  <aside class="ui-console q24-con ui-in" style="--d:1500ms">
    <div class="ui-radar"><i class="ui-sweep"></i><i class="c"></i><i class="d d1"></i><i class="d d2 red"></i><i class="d d3"></i></div>
    <div><b>Console de scan</b><p class="ui-radar-l">En attente</p></div>
  </aside>
  <div class="ui-phone ui-in" style="--d:1700ms;--dy:60px">
    <div class="ui-screen">
      <div class="ui-status"><span>09:00</span><span class="bars"><i></i><i></i><i></i></span></div>
      <div class="ui-body">
        <div class="apph"><b>Accueil</b><span class="applogo"><svg class="ui-rings" viewBox="0 0 46 30" aria-hidden="true"><circle cx="15" cy="15" r="11"/><circle class="r" cx="31" cy="15" r="11"/></svg></span><span class="ui-btn outline sm">Se connecter</span></div>
        <div class="apptabs"><span class="on">Litiges</span><span>Communautés</span><span>Marché</span></div>
        <div class="searchcard"><div class="ui-field"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg><span class="ui-type" data-ph="Boutique, numéro"></span><span class="paste">Coller</span></div><span class="ui-btn off vbtn">Vérifier</span></div>
        <p class="info">Boutiques : Facebook, Instagram, TikTok, Tayara · Numér…</p>
        <p class="try">Essayer : <span class="ui-chip">une boutique</span><span class="ui-chip">un numéro</span><span class="ui-chip">un produit</span></p>
        <p class="ui-eyebrow">Boutiques vérifiées</p>
        <div class="ui-chips"><span class="ui-chip">@chic.store.demo</span><span class="ui-chip">@mode.sfax.demo</span></div>
        <p class="feed"><b>Litiges publics · les plus récents</b><span>12 litiges</span></p>
      </div>
      <div class="ui-tabs"><span class="on"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/></svg>Accueil</span><span><svg><use href="#i-scan"/></svg>Vérifier</span><span><svg><use href="#i-users"/></svg>Communautés</span></div>
    </div>
  </div>
  <aside class="notes">Thank you for your attention. I am happy to answer your questions. I prepared short answers to the questions I expect, in the appendix: for example how we stop fake claims, why stores would join, or how privacy follows Law 2004-63. I can also go back to any slide, or open the live system again to show a detail. Thank you again.</aside>
</section>
`);
