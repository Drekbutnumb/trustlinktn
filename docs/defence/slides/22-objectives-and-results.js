document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-goals ui" data-label="Objectives and results" data-part="4" data-time="40">
  <style>
    .s-goals .goals{display:grid;gap:16px;margin-top:34px}
    .s-goals .goal{display:grid;grid-template-columns:104px 1fr 36px 628px 156px;align-items:center;gap:22px;padding:16px 28px;height:184px}
    .s-goals .goal .ob{display:flex;flex-direction:column;gap:14px}
    .s-goals .goal .ob .lab{letter-spacing:.12em;text-transform:uppercase}
    .s-goals .goal .no{font:600 84px/1 var(--fd);letter-spacing:-.04em;color:var(--text);transition:color .4s}
    .s-goals .goal.now .no{color:var(--red-text)}
    .s-goals .goal h3{font-size:28px;line-height:1.2}
    .s-goals .garr{position:relative;height:2px;background:var(--trace)}
    .s-goals .q22-chain{display:flex;align-items:flex-start;gap:0}
    .s-goals .q22-n{flex:none;width:192px;display:flex;flex-direction:column;gap:10px;opacity:0;transform:translateY(10px);transition:opacity .5s var(--ease) calc(260ms + var(--i) * 230ms),transform .6s var(--ease) calc(260ms + var(--i) * 230ms)}
    .s-goals .goal.on .q22-n,.s-goals.full .q22-n{opacity:1;transform:none}
    .s-goals .q22-n .g{display:grid;place-items:center;width:62px;height:62px;border-radius:18px;border:1px solid var(--ui-line-hi);background:var(--ui-panel2)}
    .s-goals .q22-n .g svg{width:34px;height:34px;fill:none;stroke:var(--ui-text);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    .s-goals .q22-n b{font-size:24px;line-height:1.18;font-weight:600;letter-spacing:-.01em;color:var(--ui-text)}
    .s-goals .q22-n span{font-size:22px;line-height:1.2;color:var(--ui-muted)}
    .s-goals .q22-a{flex:1;min-width:20px;height:2px;margin-top:30px;background:var(--ui-line-hi);position:relative;transform:scaleX(0);transform-origin:left;transition:transform .5s var(--ease) calc(420ms + var(--i) * 230ms)}
    .s-goals .q22-a::after{content:"";position:absolute;right:0;top:-4px;width:9px;height:9px;border-top:2px solid var(--red);border-right:2px solid var(--red);transform:rotate(45deg)}
    .s-goals .goal.on .q22-a,.s-goals.full .q22-a{transform:none}
    .s-goals .goal .delivered{justify-self:end;display:inline-flex;align-items:center;gap:8px;padding:8px 16px;border:3px solid var(--red-text);border-radius:14px;background:transparent;font-size:24px;letter-spacing:.02em;font-weight:600;color:var(--red-text);opacity:0;transform:scale(1.55) rotate(-12deg);transition:opacity .25s linear 1.1s,transform .45s var(--ease) 1.1s}
    .s-goals .goal.on .delivered,.s-goals.full .delivered{opacity:1;transform:rotate(-4deg)}
    .s-goals .delivered svg.li{width:24px;height:24px;margin:0;stroke-width:2.6}
    .s-goals .beyond{display:flex;align-items:center;gap:26px;margin-top:26px;padding-top:22px}
    .s-goals .beyond .lab{letter-spacing:.02em}
    .s-goals .beyond ul{display:flex;flex-wrap:nowrap;gap:12px}
    .s-goals .beyond li{display:inline-flex;align-items:center;gap:9px;font-size:22px;font-weight:600;padding:7px 16px 7px 12px;border:1px solid var(--ui-line-hi);border-radius:999px;background:var(--ui-panel);white-space:nowrap}
    .s-goals .beyond li svg{width:24px;height:24px;fill:none;stroke:var(--ui-text);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    @media (prefers-reduced-motion:reduce){
      .s-goals .q22-n,.s-goals .q22-a,.s-goals .goal .delivered{transition:none}
    }
  </style>
  <p class="eyebrow mono sr"><span class="idx">22</span>Objectives and results</p>
  <h2 class="sr">The validated proposal, delivered.</h2>
  <div class="goals">
    <article class="goal panel b" data-step="1"><i class="scan" aria-hidden="true"></i>
      <div class="ob"><p class="mono lab">Objective</p><span class="no">1</span></div>
      <h3>A registration-gated, evidence-mandatory reporting and trust-scoring platform</h3>
      <i class="garr" aria-hidden="true"></i>
      <div class="q22-chain">
        <div class="q22-n" style="--i:0"><span class="g"><svg><use href="#i-phone"/></svg></span><b>SMS code first</b></div><i class="q22-a" style="--i:0"></i>
        <div class="q22-n" style="--i:1"><span class="g"><svg><use href="#i-photo"/></svg></span><b>No claim without a photo</b></div><i class="q22-a" style="--i:1"></i>
        <div class="q22-n" style="--i:2"><span class="g"><svg><use href="#i-scale"/></svg></span><b>Internal score</b></div>
      </div>
      <span class="delivered mono"><svg class="li"><use href="#i-check"/></svg>Delivered</span>
    </article>
    <article class="goal panel b" data-step="2"><i class="scan" aria-hidden="true"></i>
      <div class="ob"><p class="mono lab">Objective</p><span class="no">2</span></div>
      <h3>AI to extract, verify and cross-reference evidence across platforms and languages</h3>
      <i class="garr" aria-hidden="true"></i>
      <div class="q22-chain">
        <div class="q22-n" style="--i:0"><span class="g"><svg><use href="#i-text"/></svg></span><b>OCR, Derja, Arabizi</b></div><i class="q22-a" style="--i:0"></i>
        <div class="q22-n" style="--i:1"><span class="g"><svg><use href="#i-spark"/></svg></span><b>12 checks on 72 cases</b></div><i class="q22-a" style="--i:1"></i>
        <div class="q22-n" style="--i:2"><span class="g"><svg><use href="#i-shield"/></svg></span><b>A moderator decides</b></div>
      </div>
      <span class="delivered mono"><svg class="li"><use href="#i-check"/></svg>Delivered</span>
    </article>
    <article class="goal panel b" data-step="3"><i class="scan" aria-hidden="true"></i>
      <div class="ob"><p class="mono lab">Objective</p><span class="no">3</span></div>
      <h3>Cross-platform identity resolution and a weighted, tiered trust classification</h3>
      <i class="garr" aria-hidden="true"></i>
      <div class="q22-chain">
        <div class="q22-n" style="--i:0"><span class="g"><svg><use href="#i-link"/></svg></span><b>Pages, numbers, wallets, labels</b></div><i class="q22-a" style="--i:0"></i>
        <div class="q22-n" style="--i:1"><span class="g"><svg><use href="#i-users"/></svg></span><b>Independence groups</b></div><i class="q22-a" style="--i:1"></i>
        <div class="q22-n" style="--i:2"><span class="g"><svg><use href="#i-flag"/></svg></span><b>Public tiers</b></div>
      </div>
      <span class="delivered mono"><svg class="li"><use href="#i-check"/></svg>Delivered</span>
    </article>
  </div>
  <div class="beyond b" data-step="4">
    <p class="mono lab">Beyond the proposal</p>
    <ul>
      <li class="rv" style="--i:0"><svg><use href="#i-reply"/></svg>Public dispute threads</li>
      <li class="rv" style="--i:1"><svg><use href="#i-store"/></svg>The Marché, paid at delivery</li>
      <li class="rv" style="--i:2"><svg><use href="#i-chat"/></svg>Conversations</li>
      <li class="rv" style="--i:3"><svg><use href="#i-users"/></svg>Communities</li>
      <li class="rv" style="--i:4"><svg><use href="#i-phone"/></svg>The Android app</li>
    </ul>
  </div>
  <aside class="notes">Back to the validated proposal. Its three objectives are met. One: a registration-gated, evidence-mandatory reporting and trust-scoring platform. An account exists only after an SMS code, and no claim is sent without a photo. Two: AI that extracts, checks and cross-references evidence across platforms and languages, with twelve checks measured on a benchmark of seventy-two drawn cases, while a moderator decides. Three: cross-platform identity resolution with a weighted, tiered trust classification. The project also grew beyond the proposal: public dispute threads, the Marché, conversations, communities, and the Android app.</aside>
</section>
`);
