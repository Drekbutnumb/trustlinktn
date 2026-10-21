document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-dev s-dispute" data-label="A public dispute" data-part="1" data-time="45">
  <style>
    .s-dispute .pcol{width:620px}
    .s-dispute h2{max-width:620px}
    .s-dispute .calls{margin-top:46px;gap:26px}
    .s-dispute .calls p{font-size:28px;line-height:1.35}
    .s-dispute .cap9{position:absolute;left:800px;top:70px;display:flex;align-items:center;gap:14px;font-size:22px;color:var(--faint);white-space:nowrap}
    .s-dispute .ui-dispute{font-size:26px;line-height:1.35}
    .s-dispute .blk{transition:opacity .5s var(--ease)}
    .s-dispute.focus-1 .blk:not(.f1),.s-dispute.focus-2 .blk:not(.f2),.s-dispute.focus-3 .blk:not(.f3){opacity:.3}
    .s-dispute.focus-1 .f1 .ui-state{color:var(--red-text);border-color:var(--red)}
    .s-dispute.focus-3 .f3 .rp{color:var(--red-text);border-color:var(--red)}
    .s-dispute .ui-topbar{padding:10px 22px;gap:18px}
    .s-dispute .ui-topbar .ui-store .nm{font-size:28px}
    .s-dispute .ui-topbar .ui-store .nm small{font-size:22px;font-weight:400;color:var(--ui-muted)}
    .s-dispute .ui-topbar .ui-chip{font-size:22px}
    .s-dispute .ui-stateband{padding:8px 22px;gap:16px;font-family:var(--fs);font-weight:400;font-size:22px}
    .s-dispute .ui-stateband .ui-state{font-size:24px}
    .s-dispute .ui-thread{padding:12px 22px;gap:12px}
    .s-dispute .ui-thread::before{left:49px}
    .s-dispute .ui-entry{gap:6px}
    .s-dispute .ui-avatar svg{width:28px;height:28px;fill:none;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    .s-dispute .ui-entry .ui-who{gap:4px 14px}
    .s-dispute .ui-entry .ui-who .pen-word{display:inline-block;vertical-align:baseline}
    .s-dispute .ui-title{font-size:34px}
    .s-dispute .facts9{display:flex;flex-wrap:wrap;gap:4px 28px;padding:7px 16px;border:1px solid var(--ui-line);border-radius:14px;background:var(--ui-panel)}
    .s-dispute .facts9 div{display:flex;align-items:baseline;gap:10px;white-space:nowrap}
    .s-dispute .facts9 .ui-eyebrow{font-size:22px}
    .s-dispute .facts9 .v{font-family:var(--fm);font-weight:500;font-size:22px;color:var(--ui-text)}
    .s-dispute .ui-text{font-size:26px;line-height:1.35}
    .s-dispute .ui-mask.fixed{min-width:9em}
    .s-dispute .ui-mask.fixed.addr{min-width:11em}
    .s-dispute .ch.off,.s-dispute .ui-mask.off{visibility:hidden}
    .s-dispute .ui-proofs{gap:8px;padding:8px 14px 12px;border:1px solid var(--ui-line);border-radius:14px;background:var(--ui-panel)}
    .s-dispute .ui-proofs .tiles{gap:14px}
    .s-dispute .ui-proofs .ui-proof{width:268px;height:84px}
    .s-dispute .ui-proofs .ui-proof .pn{left:10px;top:8px;padding:0 9px;font-size:22px;line-height:1.3}
    .s-dispute .ui-proofs .ui-proof .m{left:auto;right:10px;top:8px;bottom:auto;padding:0 9px;line-height:1.3}
    .s-dispute .ui-proofs .ui-proof .m.pend{opacity:0;transform:scale(.8)}
    .s-dispute .ui-proofs .ui-proof .cp{position:absolute;left:12px;bottom:6px;font-size:22px;line-height:1.2;color:var(--ui-muted)}
    .s-dispute .ui-proofs .ui-proof svg.gl{position:absolute;right:16px;bottom:8px;width:34px;height:34px;fill:none;stroke:var(--ui-faint);stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
    .s-dispute .ui-proofs .ph-h .ui-eyebrow{font-size:22px}
    .s-dispute .ui-sep{font-size:22px}
    .s-dispute .ui-verif{font-size:26px;min-height:48px}
    .s-dispute .ui-verif .tk{width:48px;height:48px;left:1px}
    .s-dispute .ui-reply .ui-who .rp{transition:color .3s,border-color .3s}
    .s-dispute .ui-reply .ui-who .pc{display:inline-flex;align-items:center;gap:8px;padding:0 12px;border:1px solid var(--ui-line-hi);border-radius:999px;font-size:22px;color:var(--ui-muted)}
    .s-dispute .ui-reply .ui-who .pc svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.8}
    .s-dispute .ui-reply .ui-text{font-size:26px}
    .s-dispute .close{margin-top:36px}
    .s-dispute.hold1 .b[data-step="1"].on,.s-dispute.hold2 .b[data-step="2"].on,.s-dispute.hold3 .b[data-step="3"].on,.s-dispute.hold4 .b[data-step="4"].on{opacity:0}
    .s-dispute .pen9 .pen path{stroke-dashoffset:1.01;opacity:0;stroke-width:4}
    .s-dispute .pen9.on .pen path{stroke-dashoffset:0;opacity:1;animation:s09pen .8s var(--ease-pen) both}
    .s-dispute.full .pen9 .pen path{stroke-dashoffset:0;opacity:1}
    @keyframes s09pen{from{stroke-dashoffset:1.01}}
    @media (prefers-reduced-motion:reduce){.s-dispute .pen9.on .pen path{animation:none}}
  </style>
  <div class="pcol">
    <p class="eyebrow mono sr"><span class="idx">09</span>In the product</p>
    <h2 class="sr">A public dispute shows facts, not a verdict.</h2>
    <ol class="calls">
      <li class="b" data-step="1"><span class="n mono">1</span><div><h3>The state describes the evidence</h3><p>Never a label on the store.</p></div></li>
      <li class="b" data-step="2"><span class="n mono">2</span><div><h3>People are masked</h3><p>The buyer is “Acheteur”. Originals stay private.</p></div></li>
      <li class="b" data-step="3"><span class="n mono">3</span><div><h3>The store answers with proof</h3><p>Same thread, turn by turn.</p></div></li>
    </ol>
    <p class="close b" data-step="4">Facts about the store are public. <span>The people stay private.</span></p>
  </div>
  <p class="cap9 mono sr" style="--d:200ms">/disputes/TL-2026-0626 · public view<span class="tagdemo">demo data</span></p>
  <div class="ui-dispute ui sr" style="--x:800px;--y:112px;--w:1000px;--h:872px">
    <div class="ui-topbar blk f0">
      <div class="ui-store"><span class="ui-avatar">MS</span><div><div class="nm">Mode Sfax<svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-shield"/></svg><small>· Facebook</small></div><div class="hd">facebook.com/mode.sfax.demo</div></div></div>
      <div class="end"><span class="ui-chip">Décision rendue</span><span class="ui-dashes"><i></i><i></i><i></i><i></i><i></i></span>Terminé</div>
    </div>
    <div class="ui-stateband blk f1"><span class="ui-state" data-state="verified"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-shield"/></svg>Vérifié par un modérateur</span><span>Décision du jeu. 15 oct., 03:26.</span><span class="vp"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-eye"/></svg>Vue publique</span></div>
    <div class="ui-thread">
      <div class="ui-entry blk f2">
        <span class="ui-avatar"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-users"/></svg></span>
        <div class="ui-who"><b><em class="pen-word pen9">Acheteur<svg class="pen" data-pen="loop" aria-hidden="true"><path/></svg></em></b><span class="tm">21/09 08:26</span>numéro vérifié · membre depuis 2026<span class="tr">Traduire</span></div>
        <div class="ui-title">Taille différente de la commande</div>
        <div class="facts9"><div><span class="ui-eyebrow">Type</span><span class="v">Mauvaise taille, couleur ou modèle</span></div><div><span class="ui-eyebrow">Montant</span><span class="v">65.000 TND</span></div><div><span class="ui-eyebrow">Commande</span><span class="v">20/09/2026</span></div><div><span class="ui-eyebrow">Litige</span><span class="v">TL-2026-0626</span></div></div>
        <p class="ui-text">Commandit robe taille L, el commande b esmi <span class="ui-mask fixed is-on">&nbsp;</span>. Jatni taille M. El livreur 3ayatli men <span class="ui-mask lv is-on">55 123 456</span> 9bal ma ywassel w 9alli el colis 7addretou el page.</p>
        <div class="ui-proofs"><div class="ph-h"><span class="ui-eyebrow">Preuves · P1 à P2</span><span class="o">cliquer pour ouvrir</span></div><div class="tiles"><div class="tile"><div class="ui-proof"><span class="pn">P1</span><span class="m"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-eye"/></svg>masqué</span><span class="cp">Photo de l'article</span><svg class="gl" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-photo"/></svg></div></div><div class="tile"><div class="ui-proof"><span class="pn">P2</span><span class="m"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-eye"/></svg>masqué</span><span class="cp">Conversation</span><svg class="gl" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-chat"/></svg></div></div></div></div>
      </div>
      <div class="blk f2"><div class="ui-sep">Vérification<i></i><small>avant toute publication</small></div></div>
      <div class="ui-verif blk f2"><span class="tk"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-check"/></svg></span><b>Vérifiée par un modérateur.</b><span class="tm">21/09 13:26</span></div>
      <div class="blk f3"><div class="ui-sep">Tour 1<i></i><small>par partie : une réponse, puis un ajout possible</small></div></div>
      <div class="ui-entry ui-reply blk f3">
        <span class="ui-avatar round">MS</span>
        <div class="ui-who"><b>Mode Sfax</b><span class="rp">Réponse</span><span class="tm">01/10 02:06</span><span class="pc"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-photo"/></svg>P3 · masqué</span><span class="tr">Traduire</span></div>
        <p class="ui-text rtxt">Le colis, livré au <span class="ui-mask fixed addr is-on">&nbsp;</span>, contenait bien la taille L (bon de livraison et photo au départ).</p>
      </div>
    </div>
  </div>
  <aside class="notes">Here is a real page of the demo, rebuilt, with an invented store, Mode Sfax. First, the band at the top: the state describes the evidence, here Vérifié par un modérateur. It is never a label on the store. Second, the buyer is only “Acheteur”. Names, numbers and addresses are masked, and the photos are copies whose masking a moderator confirmed. The originals stay private. Third, the store answers in the same thread, with its own proof. So the facts about the store are public, and the people stay private.</aside>
</section>
`);
(() => {
  const slide = document.currentScript.previousElementSibling;
  const live = slide.querySelector(".ui-mask.lv");
  const em = slide.querySelector(".pen9");
  const badges = [...slide.querySelectorAll(".ui-proofs .m")];
  const rtxt = slide.querySelector(".rtxt");
  const units = [];
  [...rtxt.childNodes].forEach((n) => {
    if (n.nodeType === 3) {
      const frag = document.createDocumentFragment();
      [...n.nodeValue].forEach((c) => {
        const sp = document.createElement("span");
        sp.className = "ch";
        sp.textContent = c;
        frag.appendChild(sp);
        units.push(sp);
      });
      n.replaceWith(frag);
    } else if (n.nodeType === 1) {
      units.push(n);
    }
  });
  const focus = (k) => { [1, 2, 3].forEach((i) => slide.classList.toggle("focus-" + i, i === k)); };
  TLUI.seq(slide, [
    {
      settle(on) {
        slide.classList.toggle("hold1", !on);
        focus(on ? 1 : 0);
      },
      async play(ctx) {
        slide.classList.remove("hold1");
        focus(1);
        await ctx.wait(500);
      },
    },
    {
      settle(on) {
        slide.classList.toggle("hold2", !on);
        focus(on ? 2 : 1);
        live.classList.toggle("is-on", on);
        em.classList.toggle("on", on);
        badges.forEach((b) => b.classList.toggle("pend", !on));
      },
      async play(ctx) {
        slide.classList.remove("hold2");
        focus(2);
        if (!(await ctx.wait(500))) return;
        if (!(await ctx.mask(live))) return;
        em.classList.add("on");
        for (const b of badges) b.classList.remove("pend");
        await ctx.wait(300);
      },
    },
    {
      settle(on) {
        slide.classList.toggle("hold3", !on);
        focus(on ? 3 : 2);
        units.forEach((u) => u.classList.toggle("off", !on));
      },
      async play(ctx) {
        focus(3);
        if (!(await ctx.wait(450))) return;
        slide.classList.remove("hold3");
        for (const u of units) {
          u.classList.remove("off");
          if (!(await ctx.wait(1000 / 30))) return;
        }
        await ctx.wait(300);
      },
    },
    {
      settle(on) {
        slide.classList.toggle("hold4", !on);
        focus(on ? 0 : 3);
      },
      async play(ctx) {
        slide.classList.remove("hold4");
        await ctx.wait(100);
      },
    },
  ]);
})();
