document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-context" data-label="Context" data-part="0" data-time="55">
  <style>
    .s-context .journey{position:absolute;left:120px;top:300px;width:1680px;height:330px;display:grid;grid-template-columns:1fr 46px 1fr 46px 1fr 46px 1fr;margin:0}
    .s-context .st{position:relative;display:flex;flex-direction:column;gap:14px}
    .s-context .st .lab{display:flex;align-items:center;gap:12px;font-size:22px;color:var(--faint);white-space:nowrap}
    .s-context .st .lab .n{color:var(--red-text)}
    .s-context .st .lab .n::after{content:"";display:inline-block;width:22px;height:1px;background:var(--hair2);vertical-align:middle;margin-left:12px}
    .s-context .farrow{margin-top:36px}
    .s-context .fan{position:relative;height:280px}
    .s-context .fan .ui-pagecard{position:absolute;left:0;width:100%;min-height:120px;padding:12px;gap:8px}
    .s-context .fan .ui-pagecard:nth-child(1){top:0;transform:rotate(-1.2deg)}
    .s-context .fan .ui-pagecard:nth-child(2){top:46px;transform:rotate(.6deg)}
    .s-context .fan .ui-pagecard:nth-child(3){top:92px;transform:rotate(-.5deg)}
    .s-context .fan .ui-pagecard:nth-child(4){top:138px;min-height:0}
    .s-context .ui-pagecard .pcf{font-size:22px;gap:10px;white-space:nowrap}
    .s-context .ui-pagecard .pcf b{display:inline-block;font-weight:500}
    .s-context .ui-pagecard .pcf .ui-avatar{width:36px;height:36px;border-radius:50%;font-size:22px}
    .s-context .ui-pagecard .sq i{aspect-ratio:auto;height:56px}
    .s-context .card{display:flex;flex-direction:column;gap:12px;padding:16px 18px;border:1px solid var(--ui-line);border-radius:16px;background:var(--ui-panel);box-shadow:var(--ui-shadow);color:var(--ui-text)}
    .s-context .card .ui-bubble{max-width:92%;padding:8px 14px;font-size:22px;line-height:1.3;border-radius:14px}
    .s-context .ui-label{box-shadow:var(--ui-shadow);padding:14px 14px;letter-spacing:0}
    .s-context .ui-label div{display:grid;grid-template-columns:auto 1fr;column-gap:10px;align-items:baseline}
    .s-context .ui-label div span{color:#59626f}
    .s-context .ui-label div b{text-align:right;white-space:nowrap}
    .s-context .st .lab .tagdemo{font-size:22px;letter-spacing:0;line-height:1.25;padding-top:0;padding-bottom:0}
    .s-context .pay{display:grid;grid-template-columns:44px 1fr;column-gap:14px;align-items:start;padding:16px 18px;border:1px solid var(--ui-line);border-radius:16px;background:var(--ui-panel2);color:var(--ui-text);box-shadow:var(--ui-shadow)}
    .s-context .pay p{font-size:24px;line-height:1.3;font-weight:500}
    .s-context .pay .ico{border-color:var(--ui-line);background:var(--ui-well)}
    .s-context .pay .ico svg{stroke:var(--ui-text)}
    .s-context .weak{position:absolute;left:120px;top:632px;width:1680px;display:block;margin:0;padding:0;border:0}
    .s-context .strip{display:flex;align-items:center;gap:40px;height:44px;font-family:var(--fm);font-weight:500;font-size:22px;letter-spacing:.02em;color:var(--muted);white-space:nowrap}
    .s-context .strip .ren b{font-weight:500;color:var(--text)}
    .s-context .strip .ren .old{color:var(--faint)}
    .s-context .brk{display:flex;align-items:center;gap:12px;color:var(--text)}
    .s-context .brk i{display:block;width:70px;border-top:2px dashed var(--red);transform:scaleX(0);transition:transform .5s var(--ease-io)}
    .s-context .brk .wl{transform-origin:left}
    .s-context .brk .wr{transform-origin:right}
    .s-context .brk .neq{width:30px;text-align:center;font-size:30px;line-height:1;color:var(--red-text);opacity:0;transform:scale(.6);transition:opacity .3s,transform .4s var(--ease)}
    .s-context .brk.drawn i{transform:scaleX(1)}
    .s-context .brk.broken i{transform:scaleX(.5)}
    .s-context .brk.broken .neq{opacity:1;transform:none}
    .s-context .so{margin-top:14px;font-size:28px;color:var(--muted)}
    .s-context .so strong{color:var(--text);font-weight:600}
    .s-context .risks{position:absolute;left:120px;top:750px;width:1680px;margin:0}
    .s-context .foot{position:absolute;left:120px;top:958px;margin:0}
    @media (prefers-reduced-motion:reduce){.s-context .brk i,.s-context .brk .neq{transition:none}}
  </style>
  <p class="eyebrow mono sr"><span class="idx">03</span>Context</p>
  <h2 class="sr">Four shop windows, one chat, cash at the door.</h2>
  <div class="journey b ui" data-step="1">
    <div class="st rv" style="--i:0">
      <p class="lab mono"><span class="n">01</span>Shop window</p>
      <div class="fan">
        <div class="ui-pagecard"><div class="pcf">Facebook<b>mode.sfax.demo</b></div></div>
        <div class="ui-pagecard"><div class="pcf">Instagram<b>chic.store.demo</b></div></div>
        <div class="ui-pagecard"><div class="pcf">TikTok<b class="tk" data-text="@bestdeals.tn.demo">@bestdeals.tn.demo</b></div></div>
        <div class="ui-pagecard"><div class="pcf"><span class="ui-avatar">T</span>Tayara<b>annonce</b></div><div class="sq"><i></i><i></i><i></i></div></div>
      </div>
    </div>
    <i class="farrow rv" style="--i:1" aria-hidden="true"></i>
    <div class="st rv" style="--i:1">
      <p class="lab mono"><span class="n">02</span>Order<span class="tagdemo" style="margin-left:auto">invented · demo</span></p>
      <div class="card ui-chat"><div class="ui-bubble me">Commande : robe M, Sfax</div><div class="ui-bubble them">OK, 2-3 jours, paiement à la livraison</div></div>
    </div>
    <i class="farrow rv" style="--i:2" aria-hidden="true"></i>
    <div class="st rv" style="--i:2">
      <p class="lab mono"><span class="n">03</span>Delivery</p>
      <div class="ui-label"><div><span>EXPÉDITEUR</span><b>+216 •• ••• •02</b></div><div><span>DESTINATAIRE</span><b>+216 •• ••• •07</b></div><div><b>PAIEMENT À LA LIVRAISON</b></div><div class="bc"></div></div>
    </div>
    <i class="farrow rv" style="--i:3" aria-hidden="true"></i>
    <div class="st rv" style="--i:3">
      <p class="lab mono"><span class="n">04</span>Payback</p>
      <div class="pay"><span class="ico"><svg><use href="#i-cash"/></svg></span><p>La société de livraison reverse plus tard</p></div>
    </div>
  </div>
  <div class="weak b ui" data-step="2">
    <div class="strip">
      <span class="ren">Changement de nom : <span class="old">@bestdeals.demo</span> → <b class="new" data-text="@bestdeals.tn.demo">@bestdeals.tn.demo</b></span>
      <span class="brk drawn broken"><span>chat +216 •• ••• •01</span><i class="wl"></i><b class="neq">≠</b><i class="wr"></i><span>colis +216 •• ••• •02</span></span>
    </div>
    <p class="so">Nothing ties them together: <strong>a seller's history does not follow it.</strong></p>
  </div>
  <div class="risks b" data-step="3">
    <article class="risk panel rv" style="--i:0"><p class="mono lab"><svg class="li"><use href="#i-users"/></svg>For the buyer</p><ul><li>Product differs from the photos</li><li>A deposit never arrives</li><li>Photos taken from another store</li></ul></article>
    <article class="risk panel rv" style="--i:1"><p class="mono lab"><svg class="li"><use href="#i-store"/></svg>For the store</p><ul><li>Parcel refused, buyer silent</li><li>It pays delivery and return</li><li>A different or empty item back</li></ul></article>
    <article class="risk panel rv" style="--i:2"><p class="mono lab"><svg class="li"><use href="#i-truck"/></svg>With the delivery</p><ul><li>Cash not paid back</li><li>Parcel lost, damaged, opened</li><li>Marked refused without a call</li></ul></article>
  </div>
  <p class="foot mono b" data-step="3">In the system: 7 claim types between buyers and stores, 10 about delivery, rows of a lookup table</p>
  <aside class="notes">This is how social commerce works in Tunisia. The shop window is a Facebook page, an Instagram account, a TikTok live or a Tayara listing. The order happens in a private chat. A delivery company carries the parcel, collects the cash and pays the store later. The weak point is identity: a page name can change, a page can be sold, and the number in the chat is often not the number on the parcel label. So a seller's history does not follow it. And there are risks on all three sides. In the system they are seven claim types between buyers and stores, and ten about delivery.</aside>
</section>
`);
(() => {
  const slide = document.currentScript.previousElementSibling;
  const tk = slide.querySelector(".tk");
  const ren = slide.querySelector(".ren .new");
  const wire = slide.querySelector(".brk");
  const OLD = "@bestdeals.demo";
  const NEW = "@bestdeals.tn.demo";
  TLUI.seq(slide, [
    { settle() { tk.textContent = OLD; } },
    {
      settle(on) {
        tk.textContent = on ? NEW : OLD;
        ren.textContent = on ? "@bestdeals.tn.demo" : "@bestdeals.demo";
        wire.classList.toggle("drawn", on);
        wire.classList.toggle("broken", on);
      },
      async play(ctx) {
        if (!(await ctx.wait(500))) return;
        ctx.decode(tk, NEW);
        if (!(await ctx.decode(ren, "@bestdeals.tn.demo"))) return;
        if (!(await ctx.wait(300))) return;
        wire.classList.add("drawn");
        if (!(await ctx.wait(700))) return;
        wire.classList.add("broken");
      },
    },
    { settle() { return; } },
  ]);
})();
