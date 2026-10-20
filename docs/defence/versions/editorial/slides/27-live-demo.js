Deck.slide({
  id: "demo",
  class: "s-demo",
  title: "Live demo",
  part: "Results",
  time: 30,
  notes: `Now the live demo. Everything runs on this laptop with the demo data, and each line opens the real page in a new tab.

I will check a store in Vérifier without an account, file a claim with a photo as a buyer, review it as a moderator, then show the Marché and the store dashboard Ma boutique, and the phone app preview. I come back to this slide when I finish.

If the live system fails, the original deck holds a recorded film of the same scenes.`,
  html: String.raw`
    <header class="mast"><span><b class="n">27</b>Live demo</span><span class="brand">TrustLink<b>TN</b></span></header>
    <h2 class="head xl">Live demo: <em>the real system</em>, on this laptop, with the demo data.</h2>
    <div class="g fill">
      <ol class="scenes c8">
        <li data-build="1"><span class="k">01</span><b>Vérifier · check a store by its link, no account</b><a href="http://127.0.0.1:3000/check" target="_blank" rel="noopener">127.0.0.1:3000/check</a></li>
        <li data-build="2"><span class="k">02</span><b>File a claim with a photo, as a buyer</b><a href="http://127.0.0.1:3000/disputes/new" target="_blank" rel="noopener">/disputes/new</a></li>
        <li data-build="3"><span class="k">03</span><b>Review it as a moderator: checks, masks, approval</b><a href="http://127.0.0.1:3000/moderation" target="_blank" rel="noopener">/moderation</a></li>
        <li data-build="4"><span class="k">04</span><b>The Marché and Ma boutique</b><span class="links"><a href="http://127.0.0.1:3000/market" target="_blank" rel="noopener">/market</a><a href="http://127.0.0.1:3000/dashboard" target="_blank" rel="noopener">/dashboard</a></span></li>
        <li data-build="5"><span class="k">05</span><b>The phone app preview and the API docs</b><span class="links"><a href="http://localhost:8081" target="_blank" rel="noopener">localhost:8081</a><a href="http://127.0.0.1:8000/docs" target="_blank" rel="noopener">127.0.0.1:8000/docs</a></span></li>
      </ol>
      <div class="c4 hero" data-build="1" style="justify-content:flex-end">
        <span class="v sm" style="font-size:120px">5</span>
        <span class="l">scenes, then back to this slide</span>
        <span class="s">Invented stores and people: Chic Store, Mode Sfax, BestDeals, Amira, Youssef, ColisExpress.</span>
      </div>
    </div>
    <p class="src"><span>Website 127.0.0.1:3000 · API 127.0.0.1:8000 · app preview localhost:8081</span><span>Backup: the recorded film in the original deck</span></p>
  `,
});
