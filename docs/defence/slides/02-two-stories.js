document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-hook" data-label="Two stories" data-part="0" data-time="60">
  <style>
    .s-hook .ui-phone{--pw:336px;--y:272px}
    .s-hook .ui-phone.amira{--x:150px}
    .s-hook .ui-phone.store{--x:1420px}
    .s-hook .ui-screen{font-size:22px}
    .s-hook .ui-status{padding:0 14px 0 20px}
    .s-hook .ui-status .tagdemo{font-size:22px;padding:0 10px;border-color:var(--ui-line-hi);color:var(--ui-faint)}
    .s-hook .ui-body{padding:0 14px 12px;gap:6px}
    .s-hook .ch{padding-bottom:8px;border-bottom:1px solid var(--ui-line);font-size:22px;line-height:1.25;font-weight:600;color:var(--ui-text)}
    .s-hook .ui-bubble{max-width:100%;padding:8px 12px;font-size:22px;line-height:1.3;border-radius:14px}
    .s-hook .ui-bubble .tm{display:inline;margin-left:8px;font-family:var(--fm);font-weight:500;font-size:22px;opacity:.75;white-space:nowrap}
    .s-hook .ui-bubble.sys{padding:2px 0;font-size:22px}
    .s-hook .tile{display:flex;align-items:center;gap:12px}
    .s-hook .tile .ui-proof{flex:none;width:84px;height:64px;border-radius:10px}
    .s-hook .tile .ui-proof .pn{left:8px;top:8px;font-size:22px;padding:0 8px}
    .s-hook .tile .cap{font-size:22px;line-height:1.25;color:var(--ui-text);font-weight:600}
    .s-hook .ui-post{padding:10px 12px;gap:6px}
    .s-hook .ui-post .hd{font-size:22px}
    .s-hook .ui-post .hd .ui-avatar{width:34px;height:34px;font-size:22px}
    .s-hook .ui-post p{font-size:22px;line-height:1.25}
    .s-hook .ui-post .nf{font-family:var(--fs);font-weight:400;line-height:1.25}
    .s-hook .order{display:flex;flex-direction:column;gap:2px;padding:10px 12px;border:1px solid var(--ui-line);border-radius:14px;background:var(--ui-panel)}
    .s-hook .order b{font-size:24px;font-weight:600;line-height:1.2}
    .s-hook .order span{font-size:22px;color:var(--ui-muted)}
    .s-hook .orail{list-style:none;display:flex;flex-direction:column;gap:6px;padding:4px 0 2px 6px}
    .s-hook .orail li{position:relative;display:flex;align-items:flex-start;gap:12px;font-size:22px;line-height:1.25;color:var(--ui-muted)}
    .s-hook .orail li i{flex:none;width:22px;height:22px;margin-top:3px;border-radius:50%;border:2px solid var(--ui-line-hi);display:grid;place-items:center;transition:background-color .3s,border-color .3s}
    .s-hook .orail li i::after{content:"";width:9px;height:9px;border-radius:50%;background:var(--ui-text);opacity:0;transition:opacity .3s}
    .s-hook .orail li.tick i{border-color:var(--ui-text)}
    .s-hook .orail li.tick i::after{opacity:1}
    .s-hook .orail li.tick{color:var(--ui-text)}
    .s-hook .orail li.hot i{border-color:var(--red-text)}
    .s-hook .orail li.hot i::after{background:var(--red-text)}
    .s-hook .orail li.hot{color:var(--ui-text);font-weight:600}
    .s-hook .ui-note{padding:10px 12px;gap:4px}
    .s-hook .ui-note .t{font-size:22px}
    .s-hook .ui-note div{font-size:22px;line-height:1.25;padding:5px 0}
    .s-hook .ui-note div b{color:var(--ui-text);font-weight:500}
    .s-hook .ui-it{transition:opacity .45s var(--ease),transform .55s var(--ease)}
    .s-hook .ui-it.is-off{opacity:0;transform:translateY(10px)}
    .s-hook .mid{position:absolute;left:560px;top:296px;width:800px}
    .s-hook .caps{display:flex;justify-content:space-between;font-size:22px;color:var(--faint);white-space:nowrap}
    .s-hook .caps b{font-weight:600;color:var(--text)}
    .s-hook .ghostcard{--x:560px;--y:380px;--w:800px;--h:440px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:40px;padding:26px 30px}
    .s-hook .ghostcard .ui-eyebrow{position:absolute;left:30px;top:26px;color:var(--faint)}
    .s-hook .ghostcard .none{font-family:var(--fd);font-weight:500;font-size:54px;letter-spacing:-.02em;color:var(--muted);margin-top:30px}
    .s-hook .ghostcard .none .pen path{stroke-width:6}
    .s-hook .punch{position:absolute;left:560px;top:850px;width:800px;margin:0;font-size:36px;line-height:1.18}
  </style>
  <p class="eyebrow mono sr"><span class="idx">02</span>Two stories</p>
  <h2 class="sr">One sale, two risks, <em class="pen-word">no shared record<svg class="pen" data-pen="under" aria-hidden="true"><path/></svg></em>.</h2>
  <div class="ui-phone amira b ui" data-step="1">
    <div class="ui-screen">
      <div class="ui-status"><span class="tagdemo mono">chat inventé · démo</span></div>
      <div class="ui-body">
        <div class="ch">Instagram · page trouvée hier</div>
        <div class="ui-bubble me ui-it">Bonjour, la robe existe en taille M ?<span class="tm">14:52</span></div>
        <div class="ui-bubble them ui-it">Oui, dispo. Paiement au livreur, à la porte.<span class="tm">15:55</span></div>
        <div class="ui-bubble sys ui-it">Jeudi · colis reçu</div>
        <div class="tile ui-it"><div class="ui-proof"><span class="pn">P1</span></div><span class="cap">Robe reçue ≠ photo de la page</span></div>
        <div class="ui-post ui-it"><div class="hd"><span class="ui-avatar">A</span>Groupe · avis achats (inventé)</div><p>Quelqu'un a commandé chez cette page ? J'ai reçu une autre robe que celle de la photo.</p><span class="nf">aucune preuve vérifiée</span><span class="nf">aucune réponse de la page</span></div>
      </div>
    </div>
  </div>
  <div class="ui-phone store b ui" data-step="2">
    <div class="ui-screen">
      <div class="ui-status"><span>18:10</span><span class="tagdemo mono">inventé · démo</span></div>
      <div class="ui-body">
        <div class="ch">Commandes</div>
        <div class="order ui-it"><b>Sac cuir camel</b><span>nouvelle cliente</span></div>
        <ol class="orail">
          <li class="ui-it tick"><i></i>Expédié · ColisExpress</li>
          <li class="ui-it tick"><i></i>Refusé à la porte</li>
          <li class="ui-it hot"><i></i>Livraison + retour : payés par la boutique</li>
        </ol>
        <div class="ui-note ui-it"><span class="t">Liste partagée entre vendeurs</span><div><b>+216 •• ••• •31</b> · colis refusé · dit par un vendeur</div><div><b>+216 •• ••• •58</b> · injoignable · dit par un vendeur</div><div><b>+216 •• ••• •12</b> · retour vide · dit par un vendeur</div></div>
      </div>
    </div>
  </div>
  <div class="mid">
    <p class="caps"><span class="b" data-step="1">◂ <b>Amira</b> · the buyer · demo persona</span><span class="b" data-step="2"><b>Chic Store</b> · the store · demo persona ▸</span></p>
  </div>
  <div class="ghostcard b ui" data-step="3"><span class="ui-eyebrow">Historique partagé et vérifié</span><em class="pen-word none">none<svg class="pen" data-pen="loop" aria-hidden="true"><path/></svg></em></div>
  <p class="punch b" data-step="3">Both sides decide before every sale, <span>with no shared, checked history.</span></p>
  <aside class="notes">Let me start with two stories. The names come from our demo data. Amira sees a dress on an Instagram page and orders it in the chat. She pays the courier in cash at her door, opens the parcel, and finds a different dress. What can she do? Post a warning in a Facebook group, with no proof checked and no answer from the store. Now the other side. Chic Store ships a bag to a new buyer. The buyer refuses the parcel at the door, and the store pays the delivery and the return. Its only tool is a list of numbers shared by other sellers. Both sides take a risk before every sale, with no shared, checked history.</aside>
</section>
`);
(() => {
  const slide = document.currentScript.previousElementSibling;
  const left = [...slide.querySelectorAll(".amira .ui-it")];
  const right = [...slide.querySelectorAll(".store .ui-it")];
  const rail = [...slide.querySelectorAll(".store .orail li")];
  const railState = rail.map((li) => [...li.classList].filter((c) => c === "tick" || c === "hot"));
  const setOff = (list, off) => list.forEach((el) => el.classList.toggle("is-off", off));
  const reveal = async (ctx, list, every) => {
    for (const el of list) {
      el.classList.remove("is-off");
      if (el.tagName === "LI") { const k = rail.indexOf(el); if (k >= 0) el.classList.add(...railState[k]); }
      if (!(await ctx.wait(every))) return false;
    }
    return true;
  };
  TLUI.seq(slide, [
    {
      settle(on) { setOff(left, !on); },
      async play(ctx) { if (!(await ctx.wait(380))) return; await reveal(ctx, left, 450); },
    },
    {
      settle(on) { setOff(right, !on); rail.forEach((li, k) => { if (on) li.classList.add(...railState[k]); else li.classList.remove("tick", "hot"); }); },
      async play(ctx) { rail.forEach((li) => li.classList.remove("tick", "hot")); if (!(await ctx.wait(380))) return; await reveal(ctx, right, 520); },
    },
    { settle() { return; } },
  ]);
})();
