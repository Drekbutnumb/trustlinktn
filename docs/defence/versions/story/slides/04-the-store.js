Deck.slide({
  id: "store",
  class: "s-scene s-store",
  title: "The store's side",
  part: "Act I · The deposit",
  time: 50,
  notes: `Now the other side of the same market. Chic Store is a small shop in our demo data. A new buyer orders a bag in the chat. The store packs it, ships it with its carrier and pays the fee. At the door, the buyer refuses the parcel. The store pays the delivery and the return. Its only tool is a list of numbers shared by other sellers, on one seller's word.

And a store is reported too. When a claim names it, sometimes wrongly, it needs a place to answer with its own proof, before anyone draws a conclusion.

So both sides take a risk before every sale, with no shared, checked history. That is the gap.`,
  html: String.raw`
    <header class="sc-head">
      <div>
        <p class="eyebrow"><span class="idx">Act I</span>The deposit · the store's eyes<span class="chip">Chic Store</span></p>
        <h2>Chic Store ships first, and is reported too.</h2>
        <p class="vo" data-build="3">Both sides decide before every sale, with no shared, checked history.</p>
      </div>
    </header>
    <div class="sc-stage">
      <ol class="tl">
        <li class="card flat" data-build="1"><span class="k">01 · Order</span><h3>A new buyer</h3><p>orders a bag in the chat.</p></li>
        <li class="card flat" data-build="1"><span class="k">02 · Ship</span><h3>Its own carrier</h3><p>The store pays the delivery fee.</p></li>
        <li class="card flat" data-build="1"><span class="k">03 · Door</span><h3>Refused</h3><p>The buyer does not take the parcel.</p></li>
        <li class="card flat" data-build="1"><span class="k">04 · After</span><h3>Two fees paid</h3><p>Its only tool: a list of numbers, on one seller's word.</p></li>
      </ol>
      <div class="side">
        <article class="card accent" data-build="2">
          <p class="lead">When a claim names the store, it needs a way to answer <b>with proof</b>, before any conclusion.</p>
          <p class="muted small">In the system: 7 claim types between buyers and stores, 10 about delivery, rows of a lookup table.</p>
        </article>
      </div>
    </div>
  `,
});
