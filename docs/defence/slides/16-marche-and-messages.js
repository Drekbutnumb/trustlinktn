document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-dev s-commerce" data-label="Marché and messages" data-part="2" data-time="45">
  <style>
    .s-commerce .calls{gap:24px;margin-top:36px}
    .s-commerce .calls p{font-size:28px;line-height:1.28;margin-top:4px}
    .s-commerce .calls .n{margin-top:0}
    .s-commerce .close{margin-top:36px;padding-top:22px}
    .s-commerce .ui-browser{--x:920px;--y:136px;--w:880px;--h:846px}
    .s-commerce .ui-bar .ui-url{min-width:0}
    .s-commerce .chat{position:absolute;inset:0;display:flex;flex-direction:column;gap:10px;padding:20px 26px 18px}
    .s-commerce .ui-chat-h{flex:none;display:grid;grid-template-columns:1fr auto;align-items:center;gap:6px 14px;padding-bottom:14px}
    .s-commerce .ui-chat-h .ui-eyebrow,.s-commerce .ui-chat-h .wb{grid-column:1/-1}
    .s-commerce .ui-chat-h .wb{display:flex;align-items:center;gap:12px}
    .s-commerce .ui-chat-h .ui-price{margin-left:0;font-size:26px}
    .s-commerce .ui-chat-h .ui-eyebrow{color:var(--ui-faint);transition:color .4s var(--ease);letter-spacing:.14em}
    .s-commerce[data-at="1"] .ui-chat-h .ui-eyebrow{color:var(--red-text)}
    .s-commerce .ui-chat-h .t{font-size:32px}
    .s-commerce .ui-chat-h .ui-chip{font-size:22px}
    .s-commerce .thread{flex:1;min-height:0;display:flex;flex-direction:column;justify-content:flex-end;gap:10px}
    .s-commerce .ui-bubble{max-width:90%}
    .s-commerce .ui-time{margin-top:-4px;font-size:22px}
    .s-commerce .ui-time b{font-family:var(--fs);font-weight:600;font-size:22px;color:var(--ui-text);margin-left:14px}
    .s-commerce .scanm{background:linear-gradient(var(--red),var(--red)) 0 100%/0% 3px no-repeat;padding-bottom:2px;transition:background-size .8s var(--ease-io)}
    .s-commerce .scanm.on{background-size:100% 3px}
    .s-commerce .warnwrap{display:grid;grid-template-rows:1fr;transition:grid-template-rows .4s var(--ease),opacity .4s var(--ease)}
    .s-commerce .warnwrap>div{min-height:0;overflow:hidden}
    .s-commerce .warnwrap:not(.open){grid-template-rows:0fr;opacity:0}
    .s-commerce .ui-warncard{padding:14px 18px}
    .s-commerce .ui-warncard b{font-size:26px;line-height:1.25}
    .s-commerce .ui-warncard p{font-size:24px;line-height:1.3}
    .s-commerce .ui-compose{flex:none;padding-top:12px;gap:8px}
    .s-commerce .ui-compose .ui-field{min-height:60px;font-family:var(--fs);font-weight:400;font-size:26px;color:var(--ui-faint)}
    .s-commerce .ui-compose .ui-field .ui-caret{margin-left:-6px}
    .s-commerce .ui-compose .ui-btn{height:60px}
    .s-commerce .ui-compose .ui-foot{font-size:22px;line-height:1.3}
    .s-commerce.hold2 .b[data-step="3"].on,.s-commerce.hold2 .b[data-step="4"].on,.s-commerce.hold3 .b[data-step="4"].on{opacity:0}
    .s-commerce .ui-it{transition:opacity .45s var(--ease),transform .55s var(--ease)}
    .s-commerce .ui-it.is-off{opacity:0;transform:translateY(10px)}
    @media (prefers-reduced-motion:reduce){.s-commerce .warnwrap,.s-commerce .ui-it,.s-commerce .scanm{transition:none}}
  </style>
  <div class="pcol">
    <p class="eyebrow mono sr"><span class="idx">16</span>Commerce</p>
    <h2 class="sr">A market where no money passes through.</h2>
    <ul class="mchips mono sr"><li>Verified stores only</li><li>Paid at delivery</li><li>The store's own carrier</li><li>Neutral sorting</li></ul>
    <ol class="calls">
      <li class="b" data-step="1"><span class="n mono">1</span><div><h3>Talk only about a product or an order</h3><p>No free chat between strangers.</p></div></li>
      <li class="b" data-step="2"><span class="n mono">2</span><div><h3>“Pay first” is detected</h3><p>34 phrases, four languages, Arabizi read as letters.</p></div></li>
      <li class="b" data-step="3"><span class="n mono">3</span><div><h3>A warning, never a block</h3><p>Paying at delivery is the rule. She decides.</p></div></li>
    </ol>
    <p class="close b" data-step="4">The buyer is warned. <span>Nothing is blocked.</span></p>
  </div>
  <div class="ui-browser ui sr" style="--d:300ms">
    <div class="ui-bar"><span class="lights"><i></i><i></i><i></i></span><span class="ui-url">/messages</span><span class="tagdemo mono">demo data</span></div>
    <div class="ui-page">
      <div class="chat ui-chat">
        <div class="ui-chat-h hdr">
          <span class="ui-eyebrow hq">Question sur un produit</span>
          <span class="t">Veste en jean, coupe large</span><span class="ui-price">110 DT</span>
          <span class="wb"><span class="w">avec Mode Sfax</span><span class="ui-chip">Vérifiée</span></span>
        </div>
        <div class="thread">
          <div class="ui-daterule">Dimanche 18 octobre</div>
          <div class="ui-bubble me">Bonjour, la veste existe en taille L ?</div>
          <div class="ui-time me">14:55 · vu</div>
          <div class="ui-bubble them st"><span class="p1">Oui, la taille L est disponible. Pour la réserver, </span><span class="scanm on p2">payez d'avance 30 DT par D17</span><span class="p3">, on envoie ensuite.</span></div>
          <div class="ui-time them st">15:55<b>Traduire</b><b>Signaler</b></div>
          <div class="warnwrap open"><div><div class="ui-warncard"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-shield"/></svg><div><b>Cette boutique demande un paiement avant la livraison.</b><p>Sur TrustLinkTN, on paie au livreur, quand le colis est là. Ne payez rien à l'avance. Ce message n'est pas bloqué : vous décidez.</p></div></div></div></div>
        </div>
        <div class="ui-compose">
          <div class="row"><span class="pb"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-photo"/></svg></span><div class="ui-field"><span class="hint">Votre question sur ce produit…</span><i class="ui-caret"></i></div><span class="ui-btn ink send">Envoyer</span></div>
          <p class="ui-foot">Pas de paiement à l'avance, pas de numéro : tout se règle à la livraison.</p>
        </div>
      </div>
    </div>
  </div>
  <aside class="notes">The Marché was added on top of the proposal. Verified stores sell, buyers pay at delivery only, and the store ships with its own carrier. Sorting is neutral: newest, price, or followed stores, never paid. Conversations exist only around a product or an order. Here a store answers a question and asks to be paid first, through D17, a mobile payment app. The message is not blocked. The buyer reads a warning that on TrustLinkTN you pay the courier when the parcel is there. She decides.</aside>
</section>
`);
(() => {
  const slide = document.currentScript.previousElementSibling;
  const $ = (s) => slide.querySelector(s);
  const bubble = $(".ui-bubble.st");
  const when = $(".ui-time.st");
  const p1 = $(".p1");
  const p2 = $(".p2");
  const p3 = $(".p3");
  const wrap = $(".warnwrap");
  const send = $(".send");
  const full = [p1, p2, p3].map((el) => (el.dataset.text = el.textContent));
  const setOff = (el, off) => el.classList.toggle("is-off", off);
  bubble.classList.add("ui-it");
  when.classList.add("ui-it");
  TLUI.seq(slide, [
    null,
    {
      settle(on) {
        slide.classList.remove("hold2");
        [p1, p2, p3].forEach((el, i) => { el.textContent = on ? full[i] : ""; });
        p2.classList.toggle("on", on);
        setOff(bubble, !on);
        setOff(when, !on);
      },
      async play(ctx) {
        slide.classList.add("hold2");
        if (!(await ctx.wait(500))) return;
        setOff(bubble, false);
        if (!(await ctx.type(p1, { cps: 44 }))) return;
        if (!(await ctx.type(p2, { cps: 44 }))) return;
        if (!(await ctx.type(p3, { cps: 44 }))) return;
        setOff(when, false);
        p2.classList.add("on");
        if (!(await ctx.wait(900))) return;
        slide.classList.remove("hold2");
      },
    },
    {
      settle(on) {
        slide.classList.remove("hold3");
        wrap.classList.toggle("open", on);
        send.classList.remove("ring");
      },
      async play(ctx) {
        slide.classList.add("hold3");
        wrap.classList.add("open");
        if (!(await ctx.wait(700))) return;
        send.classList.add("ring");
        if (!(await ctx.wait(1300))) return;
        send.classList.remove("ring");
        slide.classList.remove("hold3");
      },
    },
    null,
  ]);
})();
