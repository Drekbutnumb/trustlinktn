Deck.slide({
  id: "score",
  class: "s-score",
  title: "The identity graph and the score",
  part: "Guarantees",
  time: 70,
  notes: `One store has many faces. In the demo, the TikTok store BestDeals changed its handle, used one number in the chat and another on the parcel label. The identity graph links them when evidence ties them: the same account id after a rename, a number read in the evidence or on a parcel label, a wallet on a receipt. These proof edges merge clusters. A similar name or a shared photo only suggests an edge, and a moderator confirms it, because unrelated stores share stock photos. So a claim on the parcel number counts for the whole cluster.

The score is internal. Each claim reviewed by a moderator gets a weight from its type, its evidence level, the reporter's credibility, its outcome and its age, with a half-life of one year, halved once settled. Then the key idea: reporters linked by an identity group, a device, the same evidence file, a near-identical photo, or one network address shared by at most five accounts form one independence group, and each group counts once, with its strongest claim. The sum goes into a saturation curve, so the score approaches one hundred without passing it. While a watcher alert is open, the top tier is not proposed.

No API returns the number. The public sees tiers that describe the evidence.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">11</span>Identity and score</p>
    <h2>One cluster per store. One weight per independence group.</h2>
    <div class="cols-2 fill">
      <figure class="bp fill">
        <svg viewBox="0 0 840 660" preserveAspectRatio="xMidYMin meet" role="img" aria-label="Identity graph of the demo store BestDeals: its TikTok page, its former handle, its chat number, the number on its parcel label and a payment handle are linked into one cluster by proof; a similar name and a shared photo only suggest links.">
          <defs><marker id="ig-ahr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path class="ahr" d="M0 0L10 5L0 10z"/></marker></defs>
          <g data-build="1">
            <rect class="node" x="270" y="240" width="300" height="80"/><text class="t" x="420" y="272" text-anchor="middle">BestDeals · TikTok</text><text class="s" x="420" y="302" text-anchor="middle">@bestdeals.tn.demo</text>
            <path class="wire draw" pathLength="1" d="M270 266 C236 266 236 100 262 100"/><text class="s" x="140" y="196" text-anchor="middle">same account id</text>
            <rect class="node" x="2" y="60" width="260" height="80"/><text class="t" x="132" y="92" text-anchor="middle">Former handle</text><text class="s" x="132" y="122" text-anchor="middle">@bestdeals.demo</text>
          </g>
          <g data-build="2">
            <path class="wire draw" pathLength="1" d="M570 266 C604 266 604 100 578 100"/><text class="s" x="708" y="196" text-anchor="middle">read in the evidence</text>
            <rect class="node" x="578" y="60" width="260" height="80"/><text class="t" x="708" y="92" text-anchor="middle">Chat number</text><text class="s" x="708" y="122" text-anchor="middle">+216 •• ••• •01</text>
            <path class="wire draw" pathLength="1" d="M570 296 C604 296 604 440 578 440"/><text class="s" x="708" y="372" text-anchor="middle">on a parcel label</text>
            <rect class="node" x="578" y="400" width="260" height="80"/><text class="t" x="708" y="432" text-anchor="middle">Parcel-label sender</text><text class="s" x="708" y="462" text-anchor="middle">+216 •• ••• •02</text>
            <path class="wire draw" pathLength="1" d="M270 296 C236 296 236 440 262 440"/><text class="s" x="140" y="372" text-anchor="middle">on a payment receipt</text>
            <rect class="node" x="2" y="400" width="260" height="80"/><text class="t" x="132" y="432" text-anchor="middle">Payment handle</text><text class="s" x="132" y="462" text-anchor="middle">a mobile wallet</text>
          </g>
          <g data-build="3">
            <rect class="hull" x="2" y="20" width="836" height="500" rx="30"/><text class="lab red" x="420" y="38" text-anchor="middle">one cluster · merged by proof edges</text>
          </g>
          <g data-build="4">
            <path class="wire dash draw" pathLength="1" d="M360 320 C360 440 200 440 200 560"/><path class="wire dash draw" pathLength="1" d="M480 320 C480 440 640 440 640 560"/>
            <rect class="box dim" x="30" y="560" width="340" height="80"/><text class="t" x="200" y="592" text-anchor="middle">A similar name</text><text class="s" x="200" y="622" text-anchor="middle">a suggested edge, not proof</text>
            <rect class="box dim" x="470" y="560" width="340" height="80"/><text class="t" x="640" y="592" text-anchor="middle">The same photo</text><text class="s" x="640" y="622" text-anchor="middle">a moderator confirms it</text>
          </g>
          <g data-build="5">
            <rect class="node live" x="578" y="400" width="260" height="80"/>
            <path class="wire live draw" pathLength="1" d="M578 420 C540 410 530 340 574 318" marker-end="url(#ig-ahr)"/>
            <text class="lab red" x="420" y="504" text-anchor="middle">a claim on this number counts for the cluster</text>
          </g>
        </svg>
      </figure>
      <div class="stack sm">
        <p class="fx" data-build="1">S = 100 × (1 − e<sup>−ΣW<sub>g</sub> / k</sup>), k = 2 · W<sub>g</sub> = the strongest claim of group g</p>
        <p class="fx small soft" data-build="1">w<sub>i</sub> = type × evidence × (0.5 + credibility) × outcome × 2<sup>−age / half-life</sup></p>
        <ul class="list facts" data-build="2">
          <li>Only claims reviewed by a moderator count. Half-life 365 days, halved once settled. Algorithm v2.</li>
          <li>One <strong>independence group</strong>: reporters linked by an identity group, a device, an evidence file, a near-identical photo, or one network address shared by at most five accounts.</li>
          <li>While a watcher alert is open (a spike, new accounts filing together), the top tier is not proposed.</li>
        </ul>
        <p class="spec" data-build="3"><b>No API returns the number.</b> The public sees tiers that describe the evidence:</p>
        <ul class="tiers" data-build="3"><li>Aucun signalement</li><li>En examen</li><li>En examen final</li><li>Un signalement</li><li>Plusieurs signalements</li><li class="hot">Corroborés</li><li>Contesté</li><li>Résolu à l'amiable</li></ul>
      </div>
    </div>
  `,
});
