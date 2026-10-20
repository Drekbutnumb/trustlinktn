Deck.slide({
  id: "context",
  class: "s-context",
  title: "Context",
  part: "The problem",
  time: 50,
  notes: `This is how social commerce works in Tunisia. The shop window is a Facebook page, an Instagram account, a TikTok live or a Tayara listing. The order happens in a private chat. A delivery company carries the parcel, collects the cash at the door and pays the store later.

The weak point is identity. A page name can change, a page can be sold or closed, and the number in the chat is often not the number on the parcel label. Nothing ties them together, so a seller's history does not follow it.

In the system, the risks are seventeen claim types: seven between buyers and stores, ten about delivery, all rows of a lookup table.`,
  html: String.raw`
    <header class="mast"><span><b class="n">02</b>Context</span><span class="brand">TrustLink<b>TN</b></span></header>
    <h2 class="head">Four shop windows, one chat, cash at the door.</h2>
    <div class="flow">
      <article class="step" data-build="1"><span class="k">01 · Shop window</span><h3>A page or a listing</h3><p>Facebook · Instagram · TikTok live · Tayara</p></article>
      <article class="step" data-build="2"><span class="k">02 · Order</span><h3>A private chat</h3><p>Messenger · Instagram · WhatsApp</p></article>
      <article class="step" data-build="3"><span class="k">03 · Delivery</span><h3>A courier brings it</h3><p>and collects the cash at the door.</p></article>
      <article class="step" data-build="4"><span class="k">04 · Payback</span><h3>The store is paid</h3><p>later, by the delivery company.</p></article>
    </div>
    <div class="g fill top">
      <div class="c8" data-build="5">
        <p class="mast" style="border-top-width:1px;padding-top:12px"><span>Weak identifiers</span></p>
        <div class="weak" style="margin-top:18px">
          <p>A page name <b>changes</b>.</p>
          <p>A page is <b>sold or closed</b>.</p>
          <p>The chat number <b>is not</b> the parcel's number.</p>
        </div>
        <p class="note" style="margin-top:32px;font-size:36px"><b>Nothing ties them:</b> a seller's history does not follow.</p>
      </div>
      <div class="c4 kpi" data-build="6" style="border-top:1px solid var(--line);padding-top:28px">
        <span class="v" data-count="17">17</span>
        <span class="l">claim types: 7 between buyers and stores, 10 about delivery</span>
      </div>
    </div>
    <p class="src"><span>Source: report, Chapter 1 · Context and problem statement</span><span>Demo stores and people are invented</span></p>
  `,
});
