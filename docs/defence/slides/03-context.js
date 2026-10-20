document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-context" data-label="Context" data-part="0" data-time="55">
  <p class="eyebrow mono sr"><span class="idx">03</span>Context</p>
  <h2 class="sr">Four shop windows, one chat, cash at the door.</h2>
  <div class="flow b" data-step="1">
    <article class="fnode panel rv" style="--i:0"><span class="ico"><svg><use href="#i-store"/></svg></span><p class="mono lab">01 · Shop window</p><h3>A page or a listing</h3><ul class="chips mono"><li>Facebook</li><li>Instagram</li><li>TikTok live</li><li>Tayara</li></ul></article>
    <i class="farrow rv" style="--i:1" aria-hidden="true"></i>
    <article class="fnode panel rv" style="--i:1"><span class="ico"><svg><use href="#i-chat"/></svg></span><p class="mono lab">02 · Order</p><h3>A private chat</h3><ul class="chips mono"><li>Messenger</li><li>Instagram</li><li>WhatsApp</li></ul></article>
    <i class="farrow rv" style="--i:2" aria-hidden="true"></i>
    <article class="fnode panel rv" style="--i:2"><span class="ico"><svg><use href="#i-truck"/></svg></span><p class="mono lab">03 · Delivery</p><h3>A courier brings it</h3><p class="sub">and collects the cash at the door.</p></article>
    <i class="farrow rv" style="--i:3" aria-hidden="true"></i>
    <article class="fnode panel rv" style="--i:3"><span class="ico"><svg><use href="#i-cash"/></svg></span><p class="mono lab">04 · Payback</p><h3>The store is paid</h3><p class="sub">later, by the delivery company.</p></article>
  </div>
  <div class="weak b" data-step="2">
    <p class="mono lab">Weak identifiers</p>
    <ul>
      <li class="rv" style="--i:0">A page name <b>changes</b></li>
      <li class="rv" style="--i:1">A page is <b>sold or closed</b></li>
      <li class="rv" style="--i:2">The chat number <b>≠</b> the number on the parcel label</li>
    </ul>
    <p class="rv so" style="--i:3">Nothing ties them together: <strong>a seller's history does not follow it.</strong></p>
  </div>
  <div class="risks b" data-step="3">
    <article class="risk panel rv" style="--i:0"><p class="mono lab"><svg class="li"><use href="#i-users"/></svg>For the buyer</p><ul><li>The product differs from the photos or the chat</li><li>A deposit or a pre-order never arrives</li><li>The photos were taken from another store</li></ul></article>
    <article class="risk panel rv" style="--i:1"><p class="mono lab"><svg class="li"><use href="#i-store"/></svg>For the store</p><ul><li>The parcel is refused, or the buyer does not answer</li><li>It pays the delivery and the return</li><li>A different or empty item comes back</li></ul></article>
    <article class="risk panel rv" style="--i:2"><p class="mono lab"><svg class="li"><use href="#i-truck"/></svg>With the delivery</p><ul><li>The cash is not paid back to the store</li><li>A parcel is lost, damaged or opened</li><li>Marked as refused without a call</li></ul></article>
  </div>
  <p class="foot mono b" data-step="3">In the system: 7 claim types between buyers and stores, 10 about delivery, rows of a lookup table</p>
  <aside class="notes">This is how social commerce works in Tunisia. The shop window is a Facebook page, an Instagram account, a TikTok live or a Tayara listing. The order happens in a private chat. A delivery company carries the parcel, collects the cash and pays the store later. The weak point is identity: a page name can change, a page can be sold, and the number in the chat is often not the number on the parcel label. So a seller's history does not follow it. And there are risks on all three sides. In the system they are seven claim types between buyers and stores, and ten about delivery.</aside>
</section>
`);
