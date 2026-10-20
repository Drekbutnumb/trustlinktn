Deck.slide({
  id: "demo",
  class: "s-scene s-demo",
  title: "Live demo",
  part: "Live demo",
  time: 40,
  notes: `Now the story for real. Everything runs on this laptop with the demo data, and each button opens the real page in a new tab. I follow Amira's path: check a store in Vérifier without an account, file a claim with a photo as a buyer, review it as a moderator, answer as the store, then show the Marché and the store dashboard, and the phone app.

I come back to this slide when I finish. If anything fails, the original deck holds the backup film, sixteen chapters, one per scene.`,
  html: String.raw`
    <header class="sc-head">
      <div>
        <p class="eyebrow"><span class="idx">Demo</span>Live demo</p>
        <h2>The same story, on the real system.</h2>
        <p class="vo" data-build="1">On this laptop, with the demo data. Each button opens the real page in a new tab.</p>
      </div>
    </header>
    <div class="sc-stage">
      <div class="launch" data-build="1">
        <a class="lb" href="http://127.0.0.1:3000/" target="_blank" rel="noopener"><span class="lt">Landing</span><span class="n">01</span><span class="lu">127.0.0.1:3000/</span></a>
        <a class="lb" href="http://127.0.0.1:3000/check" target="_blank" rel="noopener"><span class="lt">Vérifier</span><span class="n">02</span><span class="lu">/check</span></a>
        <a class="lb" href="http://127.0.0.1:3000/disputes/new" target="_blank" rel="noopener"><span class="lt">File a claim</span><span class="n">03</span><span class="lu">/disputes/new</span></a>
        <a class="lb" href="http://127.0.0.1:3000/moderation" target="_blank" rel="noopener"><span class="lt">Moderation</span><span class="n">04</span><span class="lu">/moderation</span></a>
        <a class="lb" href="http://127.0.0.1:3000/market" target="_blank" rel="noopener"><span class="lt">Marché</span><span class="n">05</span><span class="lu">/market</span></a>
        <a class="lb" href="http://127.0.0.1:3000/dashboard" target="_blank" rel="noopener"><span class="lt">Ma boutique</span><span class="n">06</span><span class="lu">/dashboard</span></a>
        <a class="lb" href="http://localhost:8081/" target="_blank" rel="noopener"><span class="lt">Phone app preview</span><span class="n">07</span><span class="lu">localhost:8081</span></a>
        <a class="lb" href="http://127.0.0.1:8000/docs" target="_blank" rel="noopener"><span class="lt">API docs</span><span class="n">08</span><span class="lu">127.0.0.1:8000/docs</span></a>
      </div>
      <div class="stack sm">
        <article class="card flat plan" data-build="2">
          <p class="k">Amira's path, live</p>
          <ol class="list num">
            <li>Check a store in Vérifier, no account</li>
            <li>File a claim with a photo, as a buyer</li>
            <li>Review it as a moderator</li>
            <li>Answer as the store, with proof</li>
            <li>Order on the Marché, paid at delivery</li>
            <li>The phone app, offline at the door</li>
          </ol>
        </article>
        <p class="film" data-build="2"><span class="k">If the live system fails</span><span>The backup film, 16 chapters, plays from <a href="../../index.html#21" target="_blank" rel="noopener">slide 21 of the original deck</a>.</span></p>
      </div>
    </div>
  `,
});
