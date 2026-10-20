Deck.slide({
  id: "context",
  title: "Context: four shop windows, one chat, cash at the door",
  part: "1 · Context",
  time: 50,
  notes: `Section one, the context. In Tunisia a large part of online buying does not go through online shops. The shop window is a Facebook page, an Instagram account, a TikTok live or a Tayara listing. The order is agreed in a private chat, on Messenger, Instagram or WhatsApp. A delivery company carries the parcel, collects the cash at the door and pays the store later. Some sellers ask for a deposit first, through a mobile wallet such as D17 or Flouci.

Problems arise on each side. The buyer may receive a product that differs from the photos, or lose a deposit. The store pays the delivery and the return when a parcel is refused at the door. And with the delivery, the cash may not be paid back, or a parcel may be lost or marked refused without a call. In the system, these are seven claim types between buyers and stores and ten about delivery, rows of a lookup table.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>§ 1</b>Context and problem</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>Informal commerce in Tunisia runs through four shop windows, one private chat and cash at the door.</h2>
    <div class="fill stack">
      <figure class="fig" style="flex:0 0 300px" data-build="1">
        <div class="img" style="border:0;background:none;padding:0">
          <svg class="diag" viewBox="0 0 1696 258" role="img" aria-label="Four steps of a cash-on-delivery sale: a page or a listing, a private chat, a courier who collects the cash, and the delivery company paying the store later.">
            <rect class="box tint" x="4" y="24" width="370" height="200" rx="12"/>
            <text class="m" x="30" y="66">01 · SHOP WINDOW</text>
            <text class="t" x="30" y="112">A page or a listing</text>
            <text class="s" x="30" y="156">Facebook, Instagram,</text>
            <text class="s" x="30" y="190">TikTok live, Tayara</text>
            <path class="arrow" d="M378 124 H434 M422 112 L436 124 L422 136"/>
            <rect class="box tint" x="442" y="24" width="370" height="200" rx="12"/>
            <text class="m" x="468" y="66">02 · ORDER</text>
            <text class="t" x="468" y="112">A private chat</text>
            <text class="s" x="468" y="156">Messenger, Instagram,</text>
            <text class="s" x="468" y="190">WhatsApp</text>
            <path class="arrow" d="M816 124 H872 M860 112 L874 124 L860 136"/>
            <rect class="box tint" x="880" y="24" width="370" height="200" rx="12"/>
            <text class="m" x="906" y="66">03 · DELIVERY</text>
            <text class="t" x="906" y="112">A courier brings it</text>
            <text class="s" x="906" y="156">and collects the cash</text>
            <text class="s" x="906" y="190">at the door</text>
            <path class="arrow" d="M1254 124 H1310 M1298 112 L1312 124 L1298 136"/>
            <rect class="box red" x="1318" y="24" width="370" height="200" rx="12"/>
            <text class="m" x="1344" y="66">04 · PAYBACK</text>
            <text class="t" x="1344" y="112">The store is paid later</text>
            <text class="s" x="1344" y="156">by the delivery company;</text>
            <text class="s" x="1344" y="190">a deposit by D17 or Flouci</text>
          </svg>
        </div>
        <figcaption><b>Fig. 1</b> · The path of one cash-on-delivery sale. The parties know each other only through a page name, a handle or a phone number. <span class="r">Report, §1.2.1</span></figcaption>
      </figure>
      <div class="cols-3 stretch">
        <article class="card tint" data-build="2"><p class="lab">For the buyer</p><ul class="facts tight"><li>The product differs from the photos or the chat.</li><li>A deposit or a pre-order never arrives.</li><li>The photos were taken from another store.</li></ul></article>
        <article class="card tint" data-build="3"><p class="lab">For the store</p><ul class="facts tight"><li>The parcel is refused, or the buyer does not answer.</li><li>It pays the delivery and the return.</li><li>A different or empty item comes back.</li></ul></article>
        <article class="card tint" data-build="4"><p class="lab">With the delivery</p><ul class="facts tight"><li>The cash is not paid back to the store.</li><li>A parcel is lost, damaged or opened.</li><li>Marked as refused without a call.</li></ul></article>
      </div>
    </div>
    <footer class="foot"><span class="cite">[1] Tayara · [2] Facebook Marketplace</span><span class="ref">In the system: 7 claim types between buyers and stores, 10 about delivery, rows of a lookup table · Report, §1.2.2</span></footer>
  `,
});
