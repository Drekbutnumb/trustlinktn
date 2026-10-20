document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-graph" data-label="The identity graph" data-part="2" data-time="55">
  <p class="eyebrow mono sr"><span class="idx">11</span>The identity graph</p>
  <h2 class="sr">One store, many faces, one record.</h2>
  <svg class="idg" viewBox="-30 0 1100 650" role="img" aria-label="Identity graph of the demo store BestDeals: its TikTok page, its former handle, its chat number, the number on its parcel label and a payment handle are linked into one cluster by proof; a similar name and a shared photo only suggest links.">
    <rect class="hull b" data-step="3" x="-22" y="22" width="1084" height="492" rx="64"/>
    <text class="hull-l b mono" data-step="3" x="520" y="120" text-anchor="middle">One cluster</text>
    <g class="ed proof b" data-step="1"><path pathLength="1" d="M380 266 C330 266 330 100 280 100"/><text x="140" y="212" text-anchor="middle">same account id</text></g>
    <g class="ed proof b" data-step="2"><path pathLength="1" d="M660 266 C710 266 710 100 760 100"/><text x="900" y="212" text-anchor="middle">number in the evidence</text></g>
    <g class="ed proof b" data-step="2" style="--dl:200ms"><path pathLength="1" d="M660 302 C710 302 710 440 760 440"/><text x="900" y="362" text-anchor="middle">read on a parcel label</text></g>
    <g class="ed proof b" data-step="2" style="--dl:400ms"><path pathLength="1" d="M380 302 C330 302 330 440 280 440"/><text x="140" y="362" text-anchor="middle">on a payment receipt</text></g>
    <g class="ed sugg b" data-step="4"><path pathLength="1" d="M470 324 C470 440 295 440 295 560"/></g>
    <g class="ed sugg b" data-step="4" style="--dl:200ms"><path pathLength="1" d="M570 324 C570 440 745 440 745 560"/></g>
    <g class="nd main b" data-step="1"><rect x="380" y="244" width="280" height="80" rx="22"/><text class="t" x="520" y="277" text-anchor="middle">BestDeals · TikTok</text><text class="s" x="520" y="308" text-anchor="middle">@bestdeals.tn.demo</text></g>
    <g class="nd b" data-step="1"><rect x="0" y="60" width="280" height="80" rx="20"/><text class="t" x="140" y="93" text-anchor="middle">Former handle</text><text class="s" x="140" y="124" text-anchor="middle">@bestdeals.demo</text></g>
    <g class="nd b" data-step="2"><rect x="760" y="60" width="280" height="80" rx="20"/><text class="t" x="900" y="93" text-anchor="middle">Chat number</text><text class="s" x="900" y="124" text-anchor="middle">+216 •• ••• •01</text></g>
    <g class="nd b" data-step="2" style="--dl:200ms"><rect x="760" y="400" width="280" height="80" rx="20"/><text class="t" x="900" y="433" text-anchor="middle">Parcel-label sender</text><text class="s" x="900" y="464" text-anchor="middle">+216 •• ••• •02</text></g>
    <g class="nd b" data-step="2" style="--dl:400ms"><rect x="0" y="400" width="280" height="80" rx="20"/><text class="t" x="140" y="433" text-anchor="middle">Payment handle</text><text class="s" x="140" y="464" text-anchor="middle">a mobile wallet</text></g>
    <g class="nd ghost b" data-step="4"><rect x="150" y="560" width="290" height="80" rx="20"/><text class="t" x="295" y="593" text-anchor="middle">A similar name</text><text class="s" x="295" y="624" text-anchor="middle">a hint, not proof</text></g>
    <g class="nd ghost b" data-step="4" style="--dl:200ms"><rect x="600" y="560" width="290" height="80" rx="20"/><text class="t" x="745" y="593" text-anchor="middle">The same photo</text><text class="s" x="745" y="624" text-anchor="middle">a hint, not proof</text></g>
    <g class="claimhit b" data-step="5"><rect class="box" x="760" y="400" width="280" height="80" rx="20"/><rect class="ping" x="760" y="400" width="280" height="80" rx="20"/><path class="hitpath" pathLength="1" d="M756 428 C716 418 706 344 664 322"/></g>
  </svg>
  <ol class="gpts">
    <li class="b" data-step="1"><span class="n mono">1</span><div><h3>A renamed page keeps its history</h3><p>The TikTok store is bound to its permanent account id, not its handle.</p></div></li>
    <li class="b" data-step="2"><span class="n mono">2</span><div><h3>Proof links identifiers</h3><p>A number in the evidence, a sender on a parcel label, a wallet on a receipt.</p></div></li>
    <li class="b" data-step="4"><span class="n mono">3</span><div><h3>Hints only suggest</h3><p>A similar name or a shared photo waits for a moderator. Stock photos are shared.</p></div></li>
    <li class="b" data-step="5"><span class="n mono">4</span><div><h3>A claim counts for the cluster</h3><p>A claim on the parcel number reaches the store. Vérifier gives the same answer.</p></div></li>
  </ol>
  <aside class="notes">One store has many faces. In the demo, the TikTok store BestDeals changed its handle, used one number in the chat and another on the parcel label. The identity graph links them when evidence ties them: the same account id after a rename, a number read in the evidence or on a parcel label, a wallet on a receipt. These proof links merge into one cluster. A similar name or a shared photo only suggests a link, and a moderator confirms it, because unrelated stores share stock photos. So a claim on the parcel number counts for the whole store, and a renamed page keeps its history.</aside>
</section>
`);
