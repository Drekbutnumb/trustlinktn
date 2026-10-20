document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-privacy" data-label="Privacy by design" data-part="2" data-time="60">
  <p class="eyebrow mono sr"><span class="idx">15</span>Privacy by design</p>
  <h2 class="sr">Every piece of personal data has a clear reader.</h2>
  <div class="pv">
    <article class="pvc panel b" data-step="1">
      <i class="scan" aria-hidden="true"></i>
      <header class="mono"><svg class="li"><use href="#i-phone"/></svg><span>A phone number</span></header>
      <div class="split">
        <p class="num mono rv" style="--i:0">+216 22 123 456</p>
        <p class="arrowdown rv" style="--i:1" aria-hidden="true"></p>
        <p class="e164 mono rv" style="--i:1">E.164 · +21622123456</p>
        <ul class="outs mono">
          <li class="rv" style="--i:2"><span class="k">HMAC</span><span class="v" data-fx="decode">9f2c41d0e7b3</span><span class="t">lookup</span></li>
          <li class="rv" style="--i:3"><span class="k">AES-GCM</span><span class="v" data-fx="decode">k2:Qx81vTn0</span><span class="t">key rotation</span></li>
          <li class="rv" style="--i:4"><span class="k">Hint</span><span class="v">•• ••• 456</span><span class="t">masked</span></li>
        </ul>
      </div>
      <p class="pnote rv" style="--i:5">The HMAC key lives outside the database. A plain hash would protect nothing: 8-digit numbers can be enumerated.</p>
    </article>
    <article class="pvc panel b" data-step="2">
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
      <p class="pnote rv" style="--i:4">The checked copy is public only for disputes against stores and delivery companies.</p>
    </article>
    <article class="pvc panel b" data-step="3">
      <i class="scan" aria-hidden="true"></i>
      <header class="mono"><svg class="li"><use href="#i-store"/></svg><span>A buyer's phone</span></header>
      <figure class="device inner" data-cams="1322 976 740 380">
        <div class="view">
          <div class="cam" style="width:2080px;height:1520px">
            <img class="shot" data-shot="c5-order" alt="One order seen by its buyer, with the block Vos données, pour cette commande listing each time the store looked at her number or address.">
            <svg class="overlay" viewBox="0 0 2080 1520" aria-hidden="true"><g class="marks" data-step="3"><path data-loop="1336 990 1830 1030 12" style="--dl:300ms"/><path data-under="1342 1934 1290" style="--dl:600ms"/></g></svg>
          </div>
        </div>
      </figure>
      <p class="pnote rv" style="--i:2">Shown only to the store of her order, with her consent. Each display is logged and shown to her.</p>
    </article>
  </div>
  <p class="law b" data-step="4"><span class="mono">Legal frame</span>Tunisian Organic Law No. 2004-63 on the protection of personal data</p>
  <aside class="notes">Privacy is built into the data. A phone number is normalized to E.164, then stored as an HMAC for exact matching, with a secret key outside the database, and as an AES-GCM ciphertext that keeps its key id, so keys can rotate. A plain hash would protect nothing, because eight-digit numbers can be enumerated. For evidence, originals are seen only by the uploader, by the other party once a moderator approved the claim, and by staff, each opening logged with its reason. The public sees only a masked copy that a moderator checked. One exception for phones: the store of an order sees the buyer's number, with her consent, and every display is logged and shown to her. The legal frame is Organic Law 2004-63.</aside>
</section>
`);
