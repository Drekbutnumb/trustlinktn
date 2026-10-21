document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-graph" data-label="The identity graph" data-part="2" data-time="55">
  <style>
    .s-graph .idg{top:286px}
    .s-graph .idg .bd circle{fill:var(--panel-solid);stroke:var(--hair2);stroke-width:1.5}
    .s-graph .idg .bd .gl{fill:none;stroke:var(--text);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    .s-graph .idg .nd.ghost .bd circle{stroke:var(--faint);stroke-dasharray:4 4}
    .s-graph .idg .nd.ghost .bd .gl{stroke:var(--faint)}
    .s-graph .idg .bd.rd circle{stroke:var(--red);fill:var(--red-soft)}
    .s-graph .idg .bd.rd .gl{stroke:var(--red-text)}
    .s-graph .idg .av rect{fill:var(--panel2);stroke:var(--text);stroke-width:2}
    .s-graph .idg .av text{fill:var(--text);font:600 22px var(--fm);letter-spacing:0}
    .s-graph .gpts{top:312px;gap:28px}
    .s-graph .gpts h3{font-size:28px}
    .s-graph .gpts p{font-size:28px;line-height:1.3;margin-top:4px}
    .s-graph .gpts .n{width:46px;height:46px}
    .s-graph .strip{position:absolute;left:90px;top:944px;width:1100px;height:48px;display:flex;align-items:center;gap:14px;font-family:var(--fm);font-weight:500;font-size:22px;color:var(--ui-text);white-space:nowrap}
    .s-graph .strip .eq{font-family:var(--fd);font-weight:600;font-size:34px;color:var(--red-text);padding:0 6px}
    .s-graph .strip .ui-tier{font-family:var(--fs);font-size:24px}
    .s-graph .strip .h{color:var(--ui-muted)}
  </style>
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
    <g class="nd main b" data-step="1"><rect x="380" y="244" width="280" height="80" rx="22"/><text class="t" x="520" y="277" text-anchor="middle">BestDeals · TikTok</text><text class="s" x="520" y="308" text-anchor="middle">@bestdeals.tn.demo</text><g class="av"><rect x="352" y="218" width="48" height="48" rx="12"/><text x="376" y="250" text-anchor="middle">BD</text></g><g class="bd rd"><circle cx="652" cy="248" r="21"/><use class="gl" href="#i-shield" x="641" y="237" width="22" height="22"/></g></g>
    <g class="nd b" data-step="1"><rect x="0" y="60" width="280" height="80" rx="20"/><text class="t" x="140" y="93" text-anchor="middle">Former handle</text><text class="s" x="140" y="124" text-anchor="middle">@bestdeals.demo</text><g class="bd"><circle cx="268" cy="62" r="21"/><use class="gl" href="#i-link" x="257" y="51" width="22" height="22"/></g></g>
    <g class="nd b" data-step="2"><rect x="760" y="60" width="280" height="80" rx="20"/><text class="t" x="900" y="93" text-anchor="middle">Chat number</text><text class="s" x="900" y="124" text-anchor="middle">+216 •• ••• •01</text><g class="bd"><circle cx="1028" cy="62" r="21"/><use class="gl" href="#i-phone" x="1017" y="51" width="22" height="22"/></g></g>
    <g class="nd b" data-step="2" style="--dl:200ms"><rect x="760" y="400" width="280" height="80" rx="20"/><text class="t" x="900" y="433" text-anchor="middle">Parcel-label sender</text><text class="s" x="900" y="464" text-anchor="middle">+216 •• ••• •02</text><g class="bd"><circle cx="1028" cy="402" r="21"/><use class="gl" href="#i-phone" x="1017" y="391" width="22" height="22"/></g></g>
    <g class="nd b" data-step="2" style="--dl:400ms"><rect x="0" y="400" width="280" height="80" rx="20"/><text class="t" x="140" y="433" text-anchor="middle">Payment handle</text><text class="s" x="140" y="464" text-anchor="middle">a mobile wallet</text><g class="bd"><circle cx="268" cy="402" r="21"/><use class="gl" href="#i-cash" x="257" y="391" width="22" height="22"/></g></g>
    <g class="nd ghost b" data-step="4"><rect x="150" y="560" width="290" height="80" rx="20"/><text class="t" x="295" y="593" text-anchor="middle">A similar name</text><text class="s" x="295" y="624" text-anchor="middle">a hint, not proof</text><g class="bd"><circle cx="428" cy="562" r="21"/><use class="gl" href="#i-text" x="417" y="551" width="22" height="22"/></g></g>
    <g class="nd ghost b" data-step="4" style="--dl:200ms"><rect x="600" y="560" width="290" height="80" rx="20"/><text class="t" x="745" y="593" text-anchor="middle">The same photo</text><text class="s" x="745" y="624" text-anchor="middle">a hint, not proof</text><g class="bd"><circle cx="878" cy="562" r="21"/><use class="gl" href="#i-photo" x="867" y="551" width="22" height="22"/></g></g>
    <g class="claimhit b" data-step="5"><rect class="box" x="760" y="400" width="280" height="80" rx="20"/><rect class="ping" x="760" y="400" width="280" height="80" rx="20"/><path class="hitpath" pathLength="1" d="M756 428 C716 418 706 344 664 322"/></g>
  </svg>
  <ol class="gpts">
    <li class="b" data-step="1"><span class="n mono">1</span><div><h3>A renamed page keeps its history</h3><p>Bound to its account id, not its handle.</p></div></li>
    <li class="b" data-step="2"><span class="n mono">2</span><div><h3>Proof links identifiers</h3><p>A number in the evidence, a parcel label, a wallet.</p></div></li>
    <li class="b" data-step="4"><span class="n mono">3</span><div><h3>Hints only suggest</h3><p>Similar name, shared photo: a moderator confirms.</p></div></li>
    <li class="b" data-step="5"><span class="n mono">4</span><div><h3>A claim counts for the cluster</h3><p>Vérifier gives the same answer.</p></div></li>
  </ol>
  <div class="strip ui b" data-step="5"><span class="ui-tier hot" data-tier="corroborated">Corroborés</span><span>tiktok.com/@bestdeals.tn.demo</span><span class="eq">=</span><span class="ui-tier hot" data-tier="corroborated">Corroborés</span><span class="h">@bestdeals.demo</span></div>
  <aside class="notes">One store has many faces. In the demo, the TikTok store BestDeals changed its handle, used one number in the chat and another on the parcel label. The identity graph links them when evidence ties them: the same account id after a rename, a number read in the evidence or on a parcel label, a wallet on a receipt. These proof links merge into one cluster. A similar name or a shared photo only suggests a link, and a moderator confirms it, because unrelated stores share stock photos. So a claim on the parcel number counts for the whole store, and a renamed page keeps its history.</aside>
</section>
`);
