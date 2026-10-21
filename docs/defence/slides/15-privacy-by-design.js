document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-privacy" data-label="Privacy by design" data-part="2" data-time="60">
  <style>
    .s-privacy .pvc header{font-size:24px;color:var(--text)}
    .s-privacy .pvc header svg.li{width:26px;height:26px}
    .s-privacy .pnote{font-size:26px;line-height:1.34;color:var(--soft)}
    .s-privacy .ph1{margin-top:20px;min-height:70px;padding:0 20px;font-size:32px;border-color:var(--ui-line-hi);gap:14px;white-space:nowrap}
    .s-privacy .ph1 .ui-type{font-family:var(--fm);font-weight:500;font-size:32px;letter-spacing:.02em;min-width:1px}
    .s-privacy .ph1 svg{width:28px;height:28px}
    .s-privacy .ph1 .ui-caret{margin-left:2px}
    .s-privacy .e164row{display:flex;align-items:center;gap:14px;margin:12px 0 0 18px;font-size:24px;color:var(--muted)}
    .s-privacy .e164row .arrowdown{margin:0;height:34px}
    .s-privacy .tree{list-style:none;position:relative;margin:6px 0 0 6px;padding-left:26px;display:grid;gap:10px}
    .s-privacy .tree::before{content:"";position:absolute;left:0;top:-4px;bottom:26px;width:2px;background:var(--trace);transform-origin:top;transition:transform .8s var(--ease-io)}
    .s-privacy .tree.is-off::before{transform:scaleY(0)}
    .s-privacy .tree li{position:relative;display:grid;grid-template-columns:106px auto 1fr;align-items:baseline;column-gap:8px;padding:8px 12px;border:1px solid var(--hair);border-radius:12px;background:var(--well);font-size:24px;line-height:1.2}
    .s-privacy .tree li::before{content:"";position:absolute;left:-26px;top:50%;width:26px;height:2px;background:var(--trace)}
    .s-privacy .tree .k{font-size:22px;color:var(--red-text);white-space:nowrap;letter-spacing:0}
    .s-privacy .tree .v{font-size:22px;color:var(--text);white-space:nowrap}
    .s-privacy .tree .t{font-family:var(--fs);font-size:22px;color:var(--faint);text-align:right;white-space:nowrap}
    .s-privacy .crop{overflow:hidden}
    .s-privacy .vis th,.s-privacy .vis td{padding:9px 4px}
    .s-privacy .vis{margin-top:14px}
    .s-privacy .cpy{display:grid;grid-template-columns:1fr 34px 1fr;align-items:center;gap:8px;margin-top:16px}
    .s-privacy .cpy .tile{display:flex;flex-direction:column;gap:6px;padding:10px 14px;border:1px solid var(--ui-line);border-radius:14px;background:var(--ui-panel2);min-width:0}
    .s-privacy .cpy .tile .ui-eyebrow{display:flex;align-items:center;gap:8px;letter-spacing:.1em;font-size:22px}
    .s-privacy .cpy .tile .ui-eyebrow svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round;flex:none}
    .s-privacy .cpy .tile .val{font-family:var(--fm);font-weight:500;font-size:24px;line-height:1.3;color:var(--ui-text);white-space:nowrap}
    .s-privacy .cpy .arr{justify-self:center;width:26px;height:2px;background:var(--trace);position:relative}
    .s-privacy .cpy .arr::after{content:"";position:absolute;right:0;top:-4px;width:8px;height:8px;border-top:2px solid var(--red);border-right:2px solid var(--red);transform:rotate(45deg)}
    .s-privacy .cpy .tile.pub{border-color:var(--ui-line-hi)}
    .s-privacy .ui-it{transition:opacity .45s var(--ease),transform .55s var(--ease)}
    .s-privacy .ui-it.is-off{opacity:0;transform:translateY(8px)}
    .s-privacy .law{font-size:30px}
    .s-privacy .law .mono{font-size:24px}
    @media (prefers-reduced-motion:reduce){.s-privacy .ui-it{transition:none}}
  </style>
  <p class="eyebrow mono sr"><span class="idx">15</span>Privacy by design</p>
  <h2 class="sr">Every piece of personal data has a clear reader.</h2>
  <div class="pv">
    <article class="pvc panel b ui" data-step="1">
      <i class="scan" aria-hidden="true"></i>
      <header class="mono"><svg class="li"><use href="#i-phone"/></svg><span>A phone number</span></header>
      <div class="ui-field ph1"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-phone"/></svg><span class="ui-type" data-text="+216 22 123 456">+216 22 123 456</span><i class="ui-caret" hidden></i></div>
      <div class="e164row ui-it"><span class="arrowdown" aria-hidden="true"></span><span class="mono">E.164 · +21622123456</span></div>
      <ul class="tree mono">
        <li class="ui-it"><span class="k">HMAC</span><span class="v" data-text="9f2c41d0e7b3">9f2c41d0e7b3</span><span class="t">lookup</span></li>
        <li class="ui-it"><span class="k">AES-GCM</span><span class="v" data-text="k2:Qx81vTn0">k2:Qx81vTn0</span><span class="t">key rotation</span></li>
        <li class="ui-it"><span class="k">Hint</span><span class="v">•• ••• 456</span><span class="t">masked</span></li>
      </ul>
      <p class="pnote ui-it">A plain hash protects nothing: 8-digit numbers can be enumerated.</p>
    </article>
    <article class="pvc panel b ui" data-step="2">
      <i class="scan" aria-hidden="true"></i>
      <header class="mono"><svg class="li"><use href="#i-photo"/></svg><span>An evidence file</span></header>
      <table class="vis">
        <thead><tr><th class="mono">Who sees</th><th class="mono">Original</th><th class="mono">Masked copy</th></tr></thead>
        <tbody>
          <tr class="rv" style="--i:0"><th>The uploader</th><td class="y">Yes</td><td class="y">Yes</td></tr>
          <tr class="rv" style="--i:1"><th>The other party</th><td class="y">Once approved</td><td class="y">Yes</td></tr>
          <tr class="rv" style="--i:2"><th>Staff</th><td class="y">Audited</td><td class="y">Yes</td></tr>
          <tr class="rv" style="--i:3"><th>Everyone else</th><td class="n">Never</td><td class="y">Checked copy</td></tr>
        </tbody>
      </table>
      <div class="cpy ui-it">
        <div class="tile"><span class="ui-eyebrow"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-lock"/></svg>Original</span><span class="val">55 123 456</span></div>
        <i class="arr" aria-hidden="true"></i>
        <div class="tile pub"><span class="ui-eyebrow"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-eye"/></svg>Masked copy</span><span class="val"><span class="ui-mask is-on">55 123 456</span></span></div>
      </div>
      <p class="pnote rv" style="--i:4">Public only for stores and delivery companies.</p>
    </article>
    <article class="pvc panel b" data-step="3">
      <i class="scan" aria-hidden="true"></i>
      <header class="mono"><svg class="li"><use href="#i-store"/></svg><span>A buyer's phone</span></header>
      <figure class="device inner">
        <div class="view">
          <svg class="overlay crop" viewBox="1322 923 740 485" preserveAspectRatio="xMidYMid slice" role="img" aria-label="One order seen by its buyer, with the block Vos données, pour cette commande listing each time the store looked at her number or address.">
            <image class="for-light" href="../report/figures/screens/c5-order.png" x="0" y="0" width="2080" height="1520"/>
            <image class="for-dark" href="../report/figures/screens/c5-order-dark.png" x="0" y="0" width="2080" height="1520"/>
            <g class="marks" data-step="3"><path data-loop="1336 990 1830 1030 12" style="--dl:300ms"/><path data-under="1342 1934 1290" style="--dl:600ms"/></g>
          </svg>
        </div>
      </figure>
      <p class="pnote rv" style="--i:2">Shown to the store of her order, with her consent. Each display is logged and shown to her.</p>
    </article>
  </div>
  <p class="law b" data-step="4"><span class="mono">Legal frame</span>Tunisian Organic Law No. 2004-63 on the protection of personal data</p>
  <aside class="notes">Privacy is built into the data. A phone number is normalized to E.164, then stored as an HMAC for exact matching, with a secret key outside the database, and as an AES-GCM ciphertext that keeps its key id, so keys can rotate. A plain hash would protect nothing, because eight-digit numbers can be enumerated. For evidence, originals are seen only by the uploader, by the other party once a moderator approved the claim, and by staff, each opening logged with its reason. The public sees only a masked copy that a moderator checked. One exception for phones: the store of an order sees the buyer's number, with her consent, and every display is logged and shown to her. The legal frame is Organic Law 2004-63.</aside>
</section>
`);
(() => {
  const slide = document.currentScript.previousElementSibling;
  const $ = (s) => slide.querySelector(s);
  const $$ = (s) => [...slide.querySelectorAll(s)];
  const card1 = $(".pvc[data-step='1']");
  const num = card1.querySelector(".ui-type");
  const caret = card1.querySelector(".ui-caret");
  const e164 = card1.querySelector(".e164row");
  const rows = [...card1.querySelectorAll(".tree li")];
  const note1 = card1.querySelector(".pnote");
  const tree = card1.querySelector(".tree");
  const hidden1 = [e164, tree, ...rows, note1];
  const decs = [rows[0].querySelector(".v"), rows[1].querySelector(".v")];
  const card2 = $(".pvc[data-step='2']");
  const cpy = card2.querySelector(".cpy");
  const mask = card2.querySelector(".ui-mask");
  const setOff = (list, off) => list.forEach((el) => el.classList.toggle("is-off", off));
  TLUI.seq(slide, [
    {
      settle(on) {
        num.textContent = on ? num.dataset.text : "";
        caret.hidden = true;
        setOff(hidden1, !on);
        decs.forEach((d) => { d.textContent = d.dataset.text; });
      },
      async play(ctx) {
        if (!(await ctx.wait(450))) return;
        caret.hidden = false;
        if (!(await ctx.type(num, { cps: 18, caret: true }))) return;
        if (!(await ctx.wait(260))) return;
        caret.hidden = true;
        e164.classList.remove("is-off");
        tree.classList.remove("is-off");
        if (!(await ctx.wait(520))) return;
        for (let i = 0; i < rows.length; i += 1) {
          rows[i].classList.remove("is-off");
          if (decs[i]) ctx.decode(decs[i], decs[i].dataset.text);
          if (!(await ctx.wait(420))) return;
        }
        note1.classList.remove("is-off");
      },
    },
    {
      settle(on) {
        cpy.classList.toggle("is-off", !on);
        mask.classList.toggle("is-on", on);
      },
      async play(ctx) {
        if (!(await ctx.wait(1500))) return;
        cpy.classList.remove("is-off");
        if (!(await ctx.wait(700))) return;
        await ctx.mask(mask);
      },
    },
    null,
    null,
  ]);
})();
