document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-demo" data-label="Live demo" data-part="4" data-time="50">
  <div class="dcol">
    <p class="eyebrow mono sr"><span class="idx">21</span>Live demo</p>
    <h2 class="display sr">Live demo.</h2>
    <p class="dsub sr">The real system, on this laptop, with the demo data.</p>
    <div class="launch sr">
      <a class="lb" data-link="web" data-path="/" target="_blank" rel="noopener"><span class="ico"><svg><use href="#i-globe"/></svg></span><span class="lt">Landing</span><span class="lu mono"></span></a>
      <a class="lb" data-link="web" data-path="/check" target="_blank" rel="noopener"><span class="ico"><svg><use href="#i-scan"/></svg></span><span class="lt">Vérifier</span><span class="lu mono"></span></a>
      <a class="lb" data-link="web" data-path="/disputes/new" target="_blank" rel="noopener"><span class="ico"><svg><use href="#i-photo"/></svg></span><span class="lt">File a claim</span><span class="lu mono"></span></a>
      <a class="lb" data-link="web" data-path="/moderation" target="_blank" rel="noopener"><span class="ico"><svg><use href="#i-shield"/></svg></span><span class="lt">Moderation</span><span class="lu mono"></span></a>
      <a class="lb" data-link="web" data-path="/market" target="_blank" rel="noopener"><span class="ico"><svg><use href="#i-store"/></svg></span><span class="lt">Marché</span><span class="lu mono"></span></a>
      <a class="lb" data-link="web" data-path="/dashboard" target="_blank" rel="noopener"><span class="ico"><svg><use href="#i-grid"/></svg></span><span class="lt">Ma boutique</span><span class="lu mono"></span></a>
      <a class="lb" data-link="app" data-path="/" target="_blank" rel="noopener"><span class="ico"><svg><use href="#i-phone"/></svg></span><span class="lt">Phone app preview</span><span class="lu mono"></span></a>
      <a class="lb" data-link="api" data-path="/docs" target="_blank" rel="noopener"><span class="ico"><svg><use href="#i-server"/></svg></span><span class="lt">API docs</span><span class="lu mono"></span></a>
    </div>
  </div>
  <div class="film sr">
    <div class="player">
      <video class="vid" preload="metadata" controls playsinline aria-label="Backup recording of the demo"></video>
      <button type="button" class="poster" aria-label="Play the backup film"><span class="pp"><svg><use href="#i-play"/></svg></span><span class="pt1 mono">Backup film</span><span class="pt2 mono">16 chapters · plays here if the live demo fails</span></button>
      <div class="nofilm"><svg class="li"><use href="#i-film"/></svg><p class="mono">Film not found</p><p class="mono small">data/demo-video/trustlinktn-demo.mp4</p></div>
    </div>
    <p class="mono lab ftitle"><svg class="li"><use href="#i-film"/></svg>Backup film · 16 chapters</p>
    <ol class="chapters"></ol>
  </div>
  <aside class="notes">Now the live demo. Everything runs on this laptop with the demo data, and these buttons open the real pages. I will check a store in Vérifier without an account, file a claim with a photo as a buyer, review it as a moderator, then show the Marché and the store dashboard. Each button opens the page in a new tab, and I come back to this slide when I finish. If anything fails, the backup film on the right shows the same scenes, and each chapter button jumps to one scene.</aside>
</section>
`);
