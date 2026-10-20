Deck.slide({
  id: "one-store",
  class: "s-scene s-graph",
  title: "One store, many faces",
  part: "Act II · The check",
  time: 50,
  notes: `Why did the renamed page give the same report? Because one store has many faces, and TrustLinkTN keeps one record. In the demo, the TikTok store BestDeals changed its handle, chats from one number and ships from another.

The identity graph links them when evidence ties them: the same account id after a rename, a number read in the evidence, a sender number read on a parcel label, a wallet on a receipt. These proof links merge into one group. A similar name or a shared photo only suggests a link, drawn dashed here, and waits for a moderator, because unrelated stores share stock photos.

So a claim filed on the parcel number counts for the whole store, and Vérifier gives the same answer whichever face Amira pastes. This is the staff view of the group; numbers are shown in full only there, and that reading is logged.`,
  html: String.raw`
    <header class="sc-head">
      <div>
        <p class="eyebrow"><span class="idx">Act II</span>One store, many faces</p>
        <h2>A renamed page keeps its history.</h2>
      </div>
    </header>
    <div class="sc-stage">
      <div class="left">
        <p class="vo" data-build="1">The TikTok store changed its handle, chats from one number and ships from another. Proof ties them into one record.</p>
        <ul class="list">
          <li data-build="2"><b>Proof links:</b> the same account id after a rename, a number read in the evidence or on a parcel label, a wallet on a receipt.</li>
          <li data-build="3"><b>Hints only suggest:</b> a similar name or a shared photo waits for a moderator.</li>
          <li data-build="4"><b>A claim counts for the group:</b> filed on the parcel number, it reaches the store.</li>
        </ul>
      </div>
      <figure class="figure sc-tall" data-build="1">
        <img src="../../../report/figures/screens/c3-mod-identity-graph.png" data-dark="../../../report/figures/screens/c3-mod-identity-graph-dark.png" alt="The moderators' identity graph of the group of @bestdeals.tn.demo: its former handle @bestdeals.demo linked by the same renamed account, two phone numbers linked by a dispute and a parcel label, and two dashed suggestions from a shared photo.">
        <figcaption>Modération › Identités · the group of @bestdeals.tn.demo · staff view, demo data</figcaption>
      </figure>
    </div>
  `,
});
