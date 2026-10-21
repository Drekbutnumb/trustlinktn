document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-solution" data-label="The solution" data-part="1" data-time="45">
  <style>
    .s-solution .statement{font-size:60px;line-height:1.3;max-width:850px;margin-top:20px}
    .s-solution .mo{position:absolute;left:1100px;top:150px;width:700px;height:560px;color:var(--ui-text);font-size:26px;line-height:1.35}
    .s-solution .stp{position:absolute;left:0;top:0;width:700px;height:40px;display:flex;justify-content:space-between;align-items:center;list-style:none;font-size:22px;letter-spacing:.06em;text-transform:uppercase;color:var(--faint)}
    .s-solution .stp li{position:relative;display:flex;align-items:center;gap:10px;padding-right:12px;background:var(--bg);z-index:1;transition:color .4s}
    .s-solution .stp li i{width:16px;height:16px;border-radius:50%;border:2px solid var(--hair2);background:var(--bg);transition:background-color .4s,border-color .4s,box-shadow .4s}
    .s-solution .stp::before{content:"";position:absolute;left:0;right:0;top:19px;border-top:2px dotted var(--hair2)}
    .s-solution:is(:not([data-at]),[data-at="0"]) .s1,.s-solution[data-at="1"] .s2,.s-solution[data-at="2"] .s3,.s-solution[data-at="3"] .s4{color:var(--text)}
    .s-solution:is(:not([data-at]),[data-at="0"]) .s1 i,.s-solution[data-at="1"] .s2 i,.s-solution[data-at="2"] .s3 i,.s-solution[data-at="3"] .s4 i{background:var(--red);border-color:var(--red);box-shadow:0 0 0 6px var(--red-soft)}
    .s-solution:is([data-at="1"],[data-at="2"],[data-at="3"]) .s1 i,.s-solution:is([data-at="2"],[data-at="3"]) .s2 i,.s-solution[data-at="3"] .s3 i{background:var(--soft);border-color:var(--soft)}
    .s-solution:is([data-at="1"],[data-at="2"],[data-at="3"]) .s1,.s-solution:is([data-at="2"],[data-at="3"]) .s2,.s-solution[data-at="3"] .s3{color:var(--muted)}
    .s-solution .well{position:absolute;left:0;top:64px;width:700px;height:496px;border:1.5px dashed var(--ghost);border-radius:24px}
    .s-solution .f{position:absolute;left:0;top:64px;width:700px;height:496px;display:flex;flex-direction:column;gap:14px;padding:22px;opacity:0;transform:scale(.99);pointer-events:none;transition:opacity .45s var(--ease),transform .6s var(--ease)}
    .s-solution .f1{opacity:1;transform:none}
    .s-solution:is([data-at="1"],[data-at="2"],[data-at="3"]) .f1{opacity:0;transform:scale(.99)}
    .s-solution[data-at="1"] .f2,.s-solution[data-at="2"] .f3,.s-solution[data-at="3"] .f4{opacity:1;transform:none}
    .s-solution .ui-avatar svg{width:26px;height:26px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    .s-solution .ui-post{gap:12px;padding:20px 24px;border-radius:20px;box-shadow:var(--ui-shadow)}
    .s-solution .ui-post .hd{font-size:24px}
    .s-solution .ui-post .hd .ui-avatar{width:48px;height:48px}
    .s-solution .ui-post p{font-size:34px;line-height:1.25;font-family:var(--fd);font-weight:500;letter-spacing:-.015em}
    .s-solution .ui-post .nf{display:flex;gap:10px;flex-wrap:wrap;font-size:22px}
    .s-solution .ui-post .nf span{padding:3px 14px;border:1px dashed var(--ui-line-hi);border-radius:999px}
    .s-solution .card{display:flex;flex-direction:column;gap:12px;padding:20px 24px;border:1.5px dashed var(--ui-line-hi);border-radius:20px;background:var(--ui-panel);box-shadow:var(--ui-shadow)}
    .s-solution .card .top{display:flex;align-items:center;gap:14px}
    .s-solution .card .top .ui-state{margin-left:auto}
    .s-solution .card .who2{font-size:22px;color:var(--ui-muted);font-weight:600}
    .s-solution .card .ttl{font-family:var(--fd);font-weight:600;font-size:32px;line-height:1.12;letter-spacing:-.02em}
    .s-solution .facts2{display:grid;grid-template-columns:1fr 1fr;border:1px solid var(--ui-line);border-radius:14px;background:var(--ui-input)}
    .s-solution .facts2 div{display:flex;flex-direction:column;gap:2px;padding:10px 18px}
    .s-solution .facts2 div+div{border-left:1px solid var(--ui-line)}
    .s-solution .facts2 .v{font-family:var(--fm);font-weight:500;font-size:26px}
    .s-solution .pfl{display:flex;align-items:center;gap:18px}
    .s-solution .pfl .ui-proof{flex:none;width:200px;height:112px}
    .s-solution .pfl .line{font-size:24px;line-height:1.3;color:var(--ui-muted)}
    .s-solution .ui-proof svg.ph{position:absolute;left:50%;top:50%;width:40px;height:40px;margin:-20px 0 0 -20px;fill:none;stroke:var(--ui-faint);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
    .s-solution .rp{display:flex;flex-direction:column;gap:8px}
    .s-solution .rp .ui-who{display:flex;align-items:center;gap:12px;font-size:22px;color:var(--ui-faint)}
    .s-solution .rp .ui-who b{font-size:28px;font-weight:600;color:var(--ui-text)}
    .s-solution .rp .ui-who .rpc{padding:1px 12px;border:1px solid var(--ui-line-hi);border-radius:999px;color:var(--ui-text)}
    .s-solution .rp .ui-who .tm{font-family:var(--fm);font-weight:500;color:var(--ui-muted)}
    .s-solution .rp .ui-avatar{width:48px;height:48px;border-radius:50%;font-size:22px}
    .s-solution .rp p{font-size:28px;line-height:1.3;padding-left:60px}
    .s-solution .rp .ui-chip{margin-left:60px;align-self:flex-start}
    .s-solution .rowcard{display:flex;flex-direction:column;gap:14px;padding:22px 24px;border:1px solid var(--ui-line);border-radius:20px;background:var(--ui-panel);box-shadow:var(--ui-shadow)}
    .s-solution .rowcard .ui-rows2 div{padding:16px 0 12px}
    .s-solution .rowcard .ui-rows2 b{font-size:32px}
    .s-solution .rowcard .ui-rows2 small{font-size:24px}
    .s-solution .rowcard .ui-rows2 .r{font-size:24px}
    .s-solution .rowcard .ui-rows2 .r u{color:var(--ui-text);font-weight:600}
    .s-solution .rowcard .ui-chip{font-size:26px;padding:6px 18px}
    .s-solution .uses{top:736px}
    .s-solution .use{height:232px;padding:22px 30px}
    .s-solution .use header{display:flex;justify-content:space-between;align-items:center}
    .s-solution .use h3{font-size:36px;margin-top:10px}
    .s-solution .use p:not(.lab){font-size:28px;line-height:1.3;margin-top:8px;color:var(--soft)}
    @media (prefers-reduced-motion:reduce){.s-solution .f{transition:none}}
  </style>
  <p class="eyebrow mono sr"><span class="idx">06</span>The solution in one sentence</p>
  <h2 class="statement sr">Reports become <em class="pen-word">claims with evidence<svg class="pen" data-pen="under" aria-hidden="true"><path/></svg></em>, handled as dispute threads with a <em class="pen-word">right of reply<svg class="pen" data-pen="under" aria-hidden="true"><path/></svg></em>, and shown as <em class="pen-word">facts<svg class="pen" data-pen="loop" aria-hidden="true"><path/></svg></em>.</h2>
  <div class="mo ui sr" style="--d:300ms">
    <ol class="stp mono"><li class="s1"><i></i>Post</li><li class="s2"><i></i>Claim</li><li class="s3"><i></i>Thread</li><li class="s4"><i></i>Fact</li></ol>
    <div class="well"></div>
    <div class="f f1">
      <div class="ui-post"><div class="hd"><span class="ui-avatar round"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-users"/></svg></span>Groupe · inventé</div><p>J'ai payé 71 DT par D17 et le colis n'est jamais arrivé.</p><div class="nf"><span>aucune preuve vérifiée</span></div></div>
    </div>
    <div class="f f2">
      <div class="card">
        <div class="top"><div class="ui-store"><span class="ui-avatar">CS</span><div><div class="nm">Chic Store</div></div></div><span class="ui-state" data-state="unverified"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-clock"/></svg>Non vérifié</span></div>
        <div><div class="who2">Acheteur</div><div class="ttl">Payé 71 DT par D17, colis jamais reçu</div></div>
        <div class="facts2"><div><span class="ui-eyebrow">Montant</span><span class="v">71 DT</span></div><div><span class="ui-eyebrow">Date</span><span class="v">13 oct. 2026</span></div></div>
        <div class="pfl"><div class="ui-proof"><span class="pn">P1</span><svg class="ph" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-photo"/></svg><span class="m"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-eye"/></svg>masqué</span></div><p class="line">1 preuve · publique seulement en copie masquée</p></div>
      </div>
    </div>
    <div class="f f3">
      <div class="card">
        <div class="top"><div class="ui-store"><span class="ui-avatar">CS</span><div><div class="nm">Chic Store</div></div></div><span class="ui-state" data-state="unverified"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-clock"/></svg>Non vérifié</span></div>
        <div><div class="who2">Acheteur</div><div class="ttl">Payé 71 DT par D17, colis jamais reçu</div></div>
      </div>
      <div class="ui-sep">Tour 1<i></i></div>
      <div class="rp"><div class="ui-who"><span class="ui-avatar">CS</span><b>Chic Store</b><span class="rpc">Réponse</span><span class="tm">oct. 2026</span></div><p>Voici le suivi et la photo d'envoi.</p><span class="ui-chip"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-photo"/></svg>preuve jointe · suivi + photo</span></div>
    </div>
    <div class="f f4">
      <div class="rowcard">
        <div class="ui-store"><span class="ui-avatar">CS</span><div><div class="nm">Chic Store</div><div class="hd">instagram.com/chic.store.demo</div></div></div>
        <span class="ui-eyebrow">Signalements</span>
        <div class="ui-rows2"><div><span class="l"><b>Payé, rien reçu</b><small>Vérifié par un modérateur</small></span><span class="r">oct. 2026<u>résolu : remboursé</u></span></div></div>
        <div class="ui-sumchips"><span class="ui-chip on">1 × Payé, rien reçu</span></div>
      </div>
    </div>
  </div>
  <div class="uses">
    <article class="use panel b" data-step="1"><i class="scan" aria-hidden="true"></i><header><p class="mono lab"><span class="n">01</span>Before paying</p><span class="ico"><svg><use href="#i-link"/></svg></span></header><h3>Check a store</h3><p>A link. Facts only, no account.</p></article>
    <article class="use panel b" data-step="2"><i class="scan" aria-hidden="true"></i><header><p class="mono lab"><span class="n">02</span>Before shipping</p><span class="ico"><svg><use href="#i-lock"/></svg></span></header><h3>Check a buyer</h3><p>A verified store, a full number, a private report.</p></article>
    <article class="use panel b" data-step="3"><i class="scan" aria-hidden="true"></i><header><p class="mono lab"><span class="n">03</span>When reported</p><span class="ico"><svg><use href="#i-reply"/></svg></span></header><h3>Answer with proof</h3><p>Same thread, own evidence, before a deadline.</p></article>
  </div>
  <aside class="notes">My answer in one sentence: reports become claims with evidence, handled as dispute threads with a right of reply, and shown as facts. This gives three uses. A buyer checks a store by its link before paying, without an account. A verified store checks a buyer's number before shipping, in a private report. And whoever is reported answers with proof, in the same thread. On the right, a post without proof becomes a claim with evidence, then a thread with the store's answer, and finally one fact row in the store's report.</aside>
</section>
`);
