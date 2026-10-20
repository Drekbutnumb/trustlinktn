Deck.slide({
  id: "problem",
  class: "s-problem",
  title: "One sale, two risks",
  part: "The problem",
  time: 60,
  notes: `Two stories with demo personas. Amira buys a dress on an Instagram page and pays the courier in cash; the parcel holds another dress. Her only tool is a warning post in a group, with no proof checked and no answer from the store.

Chic Store ships a bag to a new buyer and pays the carrier; the buyer refuses the parcel at the door. The store has no way to know this buyer did the same elsewhere.

What is missing is one shared record, built from evidence and answers, never from labels.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">02</span>Two stories</p>
    <h2>One sale, two risks, <span class="red">no shared record</span>.</h2>
    <div class="cols-3 stretch fill">
      <article class="card" data-build="1">
        <h3>Amira <span class="who">the buyer</span></h3>
        <ul class="list">
          <li>Orders a dress in an Instagram chat.</li>
          <li>Pays the courier in cash at the door.</li>
          <li>The parcel holds a different dress.</li>
          <li><strong>Her only tool:</strong> a warning post. No proof checked, no answer.</li>
        </ul>
      </article>
      <article class="card" data-build="2">
        <h3>Chic Store <span class="who">the store</span></h3>
        <ul class="list">
          <li>A new buyer orders a bag in the chat.</li>
          <li>Ships with its carrier, pays the fee.</li>
          <li>The buyer refuses the parcel at the door.</li>
          <li><strong>No way to know</strong> if this buyer did it before.</li>
        </ul>
      </article>
      <article class="card accent" data-build="3">
        <h3>What is missing</h3>
        <p class="lead">One record both sides can check: claims with evidence, a right of reply, outcomes as facts.</p>
        <p class="muted">Never a label. Never a verdict by a machine.</p>
      </article>
    </div>
    <div class="stats" data-build="4">
      <div class="stat"><span class="num sm">2</span><span class="lab">sides, buyer and store</span></div>
      <div class="stat"><span class="num sm">1</span><span class="lab">shared record</span></div>
      <div class="stat"><span class="num sm">0</span><span class="lab">labels such as "scammer"</span></div>
    </div>
  `,
});
