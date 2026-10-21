document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-demo ui" data-label="Live demo" data-part="4" data-time="50">
  <style>
    .s-demo .dcol{width:860px}
    .s-demo .q21-air{position:absolute;left:612px;top:100px;display:inline-flex;align-items:center;gap:14px;padding:8px 20px 8px 18px;border:1.5px solid var(--red);border-radius:999px;background:var(--ui-red-bg);font-family:var(--fm);font-weight:500;font-size:22px;letter-spacing:.14em;text-transform:uppercase;color:var(--red-text);white-space:nowrap}
    .s-demo .dsub{font-size:28px;line-height:1.3;margin-top:22px}
    .s-demo .q21-path{display:flex;align-items:center;gap:8px;margin-top:26px;width:860px}
    .s-demo .q21-path .st{display:inline-flex;align-items:center;gap:8px;font-size:22px;font-weight:600;letter-spacing:-.01em;white-space:nowrap;color:var(--text)}
    .s-demo .q21-path .st b{display:grid;place-items:center;flex:none;width:30px;height:30px;border-radius:50%;border:2px solid var(--ui-line-hi);background:var(--ui-panel);font-family:var(--fm);font-weight:600;font-size:22px;color:var(--ui-text)}
    .s-demo .q21-path .ln{flex:1;min-width:14px;border-top:2px dashed var(--ui-line-hi)}
    .s-demo.enter .q21-path .st b{animation:q21hot .6s var(--ease) both;animation-delay:calc(1100ms + var(--i) * 380ms)}
    @keyframes q21hot{0%{background:var(--ui-panel);border-color:var(--ui-line-hi);color:var(--ui-text)}35%{background:var(--red);border-color:var(--red);color:#fff;transform:scale(1.18)}100%{background:var(--ui-ink);border-color:var(--ui-ink);color:var(--ui-on-ink);transform:none}}
    .s-demo .q21-path .st b{background:var(--ui-ink);border-color:var(--ui-ink);color:var(--ui-on-ink)}
    .s-demo .launch{display:grid;grid-template-columns:1fr 1fr;grid-template-rows:repeat(4,auto);grid-auto-flow:column;gap:16px 16px;margin-top:34px}
    .s-demo .lb{position:relative;grid-template-columns:56px 1fr;column-gap:16px;padding:14px 18px;min-height:98px;border-radius:20px;border-color:var(--ui-line);background:var(--ui-panel)}
    .s-demo .lb .ico{width:56px;height:56px;border-radius:16px;border-color:var(--ui-line);background:var(--ui-well)}
    .s-demo .lb .ico svg{width:28px;height:28px}
    .s-demo .lb .lt{font-size:28px}
    .s-demo .lb .lu{font-size:22px}
    .s-demo .lb:hover,.s-demo .lb:focus-visible{border-color:var(--red);background:var(--ui-panel);box-shadow:0 0 0 6px rgba(231,0,19,.16)}
    .s-demo .lb::after{content:attr(data-n);position:absolute;top:12px;right:14px;display:grid;place-items:center;min-width:34px;height:34px;padding:0 8px;border-radius:999px;border:2px solid var(--ui-line-hi);font-family:var(--fm);font-weight:600;font-size:22px;line-height:1;color:var(--ui-text);background:var(--ui-panel)}
    .s-demo .lb.q21-x::after{border-style:dashed;border-width:1.5px;color:var(--ui-faint);font-weight:500}
    .s-demo .lb.q21-x[data-n="start"]::after{padding:0 12px}
    .s-demo .lb.q21-s::after{background:var(--ui-ink);border-color:var(--ui-ink);color:var(--ui-on-ink)}
    .s-demo .film::before,.s-demo .film::after{content:"";position:absolute;width:26px;height:26px;border:0 solid var(--red);pointer-events:none;z-index:3}
    .s-demo .film::before{left:-14px;top:-14px;border-left-width:2px;border-top-width:2px;border-top-left-radius:8px}
    .s-demo .film::after{right:-14px;top:438px;border-right-width:2px;border-bottom-width:2px;border-bottom-right-radius:8px}
    @media (prefers-reduced-motion:reduce){
      .s-demo.enter .q21-path .st b{animation:none}
    }
  </style>
  <div class="dcol">
    <p class="eyebrow mono sr"><span class="idx">21</span>Live demo</p>
    <h2 class="display sr">Live demo.</h2>
    <span class="q21-air sr"><i class="live"></i>En direct</span>
    <p class="dsub sr">The real system, on this laptop, with the demo data.</p>
    <div class="q21-path sr" aria-label="Route of the demo">
      <span class="st" style="--i:0"><b>1</b>Vérifier</span><i class="ln"></i>
      <span class="st" style="--i:1"><b>2</b>File a claim</span><i class="ln"></i>
      <span class="st" style="--i:2"><b>3</b>Moderate</span><i class="ln"></i>
      <span class="st" style="--i:3"><b>4</b>Marché</span><i class="ln"></i>
      <span class="st" style="--i:4"><b>5</b>Ma boutique</span>
    </div>
    <div class="launch sr">
      <a class="lb q21-x" data-n="start" data-link="web" data-path="/" target="_blank" rel="noopener"><span class="ico"><svg><use href="#i-globe"/></svg></span><span class="lt">Landing</span><span class="lu mono"></span></a>
      <a class="lb q21-s" data-n="1" data-link="web" data-path="/check" target="_blank" rel="noopener"><span class="ico"><svg><use href="#i-scan"/></svg></span><span class="lt">Vérifier</span><span class="lu mono"></span></a>
      <a class="lb q21-s" data-n="2" data-link="web" data-path="/disputes/new" target="_blank" rel="noopener"><span class="ico"><svg><use href="#i-photo"/></svg></span><span class="lt">File a claim</span><span class="lu mono"></span></a>
      <a class="lb q21-s" data-n="3" data-link="web" data-path="/moderation" target="_blank" rel="noopener"><span class="ico"><svg><use href="#i-shield"/></svg></span><span class="lt">Moderation</span><span class="lu mono"></span></a>
      <a class="lb q21-s" data-n="4" data-link="web" data-path="/market" target="_blank" rel="noopener"><span class="ico"><svg><use href="#i-store"/></svg></span><span class="lt">Marché</span><span class="lu mono"></span></a>
      <a class="lb q21-s" data-n="5" data-link="web" data-path="/dashboard" target="_blank" rel="noopener"><span class="ico"><svg><use href="#i-grid"/></svg></span><span class="lt">Ma boutique</span><span class="lu mono"></span></a>
      <a class="lb q21-x" data-n="+" data-link="app" data-path="/" target="_blank" rel="noopener"><span class="ico"><svg><use href="#i-phone"/></svg></span><span class="lt">Phone app preview</span><span class="lu mono"></span></a>
      <a class="lb q21-x" data-n="+" data-link="api" data-path="/docs" target="_blank" rel="noopener"><span class="ico"><svg><use href="#i-server"/></svg></span><span class="lt">API docs</span><span class="lu mono"></span></a>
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
