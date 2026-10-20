Deck.slide({
  id: "demo",
  class: "s-demo",
  title: "Live demonstration",
  part: "Demo",
  time: 60,
  notes: `Now the live demonstration. Everything runs on this laptop with the demo data: invented stores and people, and the fictional delivery company ColisExpress. Each button opens the real page in a new tab, and I come back to this slide when I finish.

Scene one, Vérifier, without an account: a store by its link, its tier and its timeline. Scene two, I file a claim as a buyer, with one photo and the proposed masks. Scene three, I review it as a moderator, with the box that confirms the target in the evidence and the masked copy. Scene four, the Marché and Ma boutique: an order paid at delivery, seen by both sides. Then the phone app.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">18</span>Demo</p>
    <h2>The real system, on this laptop, with invented stores and people.</h2>
    <div class="cols-2 fill">
      <ol class="scenes list num" data-build="1">
        <li><b>Vérifier</b> without an account: a store by its link, its tier, its timeline.</li>
        <li><b>File a claim</b> as a buyer: the story, one photo, the proposed masks.</li>
        <li><b>Moderation</b>: checks that cite what they read, the box confirming the target in the evidence, the masked copy.</li>
        <li><b>Marché and Ma boutique</b>: an order paid at delivery, seen by both sides. Then the phone app.</li>
      </ol>
      <div class="links" data-build="2">
        <a class="lb" href="http://127.0.0.1:3000/check" target="_blank" rel="noopener"><b>Vérifier</b><span class="u">127.0.0.1:3000/check</span></a>
        <a class="lb" href="http://127.0.0.1:3000/disputes/new" target="_blank" rel="noopener"><b>File a claim</b><span class="u">127.0.0.1:3000/disputes/new</span></a>
        <a class="lb" href="http://127.0.0.1:3000/moderation" target="_blank" rel="noopener"><b>Moderation</b><span class="u">127.0.0.1:3000/moderation</span></a>
        <a class="lb" href="http://127.0.0.1:3000/market" target="_blank" rel="noopener"><b>Marché</b><span class="u">127.0.0.1:3000/market</span></a>
        <a class="lb" href="http://127.0.0.1:3000/dashboard" target="_blank" rel="noopener"><b>Ma boutique</b><span class="u">127.0.0.1:3000/dashboard</span></a>
        <a class="lb" href="http://127.0.0.1:8000/docs" target="_blank" rel="noopener"><b>API docs</b><span class="u">127.0.0.1:8000/docs</span></a>
        <a class="lb" href="http://localhost:8081/" target="_blank" rel="noopener"><b>Phone app preview</b><span class="u">localhost:8081</span></a>
      </div>
    </div>
    <figure class="bp">
      <svg viewBox="0 0 1696 110" width="1696" height="110" role="img" aria-label="The five scenes of the demonstration in order on one path: Vérifier, File a claim, Moderation, Marché, Ma boutique.">
        <g data-build="3">
        <path class="wire live draw" pathLength="1" d="M0 55 H1696"/>
        <rect class="node" x="0" y="15" width="280" height="80"/><text class="lab" x="140" y="42" text-anchor="middle">01</text><text class="t" x="140" y="78" text-anchor="middle">Vérifier</text>
        <rect class="node" x="354" y="15" width="280" height="80"/><text class="lab" x="494" y="42" text-anchor="middle">02</text><text class="t" x="494" y="78" text-anchor="middle">File a claim</text>
        <rect class="node" x="708" y="15" width="280" height="80"/><text class="lab" x="848" y="42" text-anchor="middle">03</text><text class="t" x="848" y="78" text-anchor="middle">Moderation</text>
        <rect class="node" x="1062" y="15" width="280" height="80"/><text class="lab" x="1202" y="42" text-anchor="middle">04</text><text class="t" x="1202" y="78" text-anchor="middle">Marché</text>
        <rect class="node" x="1416" y="15" width="280" height="80"/><text class="lab" x="1556" y="42" text-anchor="middle">05</text><text class="t" x="1556" y="78" text-anchor="middle">Ma boutique</text>
        </g>
        <g data-build="4"><circle class="pk" style="offset-path:path('M0 55 H1696');--run:6s"/></g>
      </svg>
    </figure>
    <p class="foot"><span>docs/demo-script.md · ColisExpress is fictional</span></p>
  `,
});
