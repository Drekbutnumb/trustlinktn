Deck.slide({
  id: "problem",
  class: "s-problem",
  title: "The problem in one drawing",
  part: "Problem",
  time: 70,
  notes: `This is how social commerce works in Tunisia. The shop window is a Facebook page, an Instagram account, a TikTok live or a Tayara listing. The order happens in a private chat. A delivery company carries the parcel, collects the cash at the door and pays the store later.

The weak point is identity. A page name can change, a page can be sold or closed, and the number in the chat is often not the number on the parcel label. Nothing ties them together, so a seller's history does not follow it.

And the risk is on all three sides: the buyer, the store and the delivery. In the system these are seven claim types between buyers and stores, and ten about delivery, rows of a lookup table.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">02</span>The problem in one drawing</p>
    <h2>Four shop windows, one chat, cash at the door.</h2>
    <figure class="bp" data-build="1">
      <svg viewBox="0 0 1696 186" width="1696" height="186" role="img" aria-label="The flow of a sale: a page or a listing, a private chat, a courier who collects the cash, and the store paid later by the delivery company.">
        <defs><marker id="pb-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="ah" d="M0 0L10 5L0 10z"/></marker></defs>
        <g data-build="1"><rect class="box" x="0" y="8" width="376" height="170"/><text class="lab" x="22" y="42">01 · Shop window</text><text class="t" x="22" y="84">A page or a listing</text><text class="s" x="22" y="120">Facebook · Instagram</text><text class="s" x="22" y="150">TikTok live · Tayara</text></g>
        <g data-build="2"><path class="wire draw" pathLength="1" d="M376 93 H436" marker-end="url(#pb-ah)"/><rect class="box" x="440" y="8" width="376" height="170"/><text class="lab" x="462" y="42">02 · Order</text><text class="t" x="462" y="84">A private chat</text><text class="s" x="462" y="120">Messenger · Instagram</text><text class="s" x="462" y="150">WhatsApp</text></g>
        <g data-build="3"><path class="wire draw" pathLength="1" d="M816 93 H876" marker-end="url(#pb-ah)"/><rect class="box" x="880" y="8" width="376" height="170"/><text class="lab" x="902" y="42">03 · Delivery</text><text class="t" x="902" y="84">A courier brings it</text><text class="s" x="902" y="120">and collects the cash</text><text class="s" x="902" y="150">at the door</text></g>
        <g data-build="4"><path class="wire draw" pathLength="1" d="M1256 93 H1316" marker-end="url(#pb-ah)"/><rect class="box" x="1320" y="8" width="376" height="170"/><text class="lab" x="1342" y="42">04 · Payback</text><text class="t" x="1342" y="84">The store is paid</text><text class="s" x="1342" y="120">later, by the</text><text class="s" x="1342" y="150">delivery company</text></g>
      </svg>
    </figure>
    <div class="cols-2 lanes fill">
      <article class="card weak" data-build="5">
        <p class="spec"><b>Weak identifiers</b></p>
        <ul class="list">
          <li>A page name <strong>changes</strong>.</li>
          <li>A page is <strong>sold or closed</strong>.</li>
          <li>The chat number <strong>is not</strong> the number on the parcel label.</li>
        </ul>
        <p class="note">Nothing ties them together: <b>a seller's history does not follow it.</b></p>
      </article>
      <div class="cols-3 stretch">
        <article class="card risk" data-build="6"><h4>For the buyer</h4><ul class="list"><li>The product differs from the photos or the chat.</li><li>A deposit or a pre-order never arrives.</li><li>The photos came from another store.</li></ul></article>
        <article class="card risk" data-build="6"><h4>For the store</h4><ul class="list"><li>The parcel is refused, or the buyer does not answer.</li><li>It pays the delivery and the return.</li><li>A different or empty item comes back.</li></ul></article>
        <article class="card risk" data-build="6"><h4>With the delivery</h4><ul class="list"><li>The cash is not paid back to the store.</li><li>A parcel is lost, damaged or opened.</li><li>Marked as refused without a call.</li></ul></article>
      </div>
    </div>
    <p class="foot" data-build="6"><span>In the system: 7 claim types between buyers and stores, 10 about delivery · rows of a lookup table</span></p>
  `,
});
