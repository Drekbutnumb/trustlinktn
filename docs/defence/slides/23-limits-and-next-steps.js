document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-limits ui" data-label="Limits and next steps" data-part="4" data-time="45">
  <style>
    .s-limits .lcols{margin-top:34px;gap:64px}
    .s-limits .lc .lab{display:flex;align-items:center;gap:12px;padding-bottom:14px;font-size:24px;font-family:var(--fm);font-weight:500;letter-spacing:.06em;text-transform:uppercase}
    .s-limits .lc .lab .ct{margin-left:auto;display:inline-grid;place-items:center;min-width:38px;height:38px;padding:0 10px;border:1.5px solid var(--ui-line-hi);border-radius:999px;font-size:22px;letter-spacing:0;color:var(--ui-text)}
    .s-limits .lc.next .lab .ct{border-color:var(--red);color:var(--red-text)}
    .s-limits .lc ul{position:relative;display:flex;flex-direction:column;gap:6px;padding-top:12px}
    .s-limits .lc ul::before{content:"";position:absolute;left:28px;top:58px;bottom:46px;width:0;border-left:2px dashed var(--ui-line-hi)}
    .s-limits .lc.next ul::before{border-left-style:solid;border-left-color:var(--ui-line-hi);transform:scaleY(0);transform-origin:top;transition:transform 1.4s var(--ease-io) .3s}
    .s-limits .lc.next.on ul::before,.s-limits.full .lc.next ul::before{transform:none}
    .s-limits .lc li{position:relative;z-index:1;display:grid;grid-template-columns:58px 1fr;column-gap:22px;align-items:center;min-height:92px;padding:0;border:0;font-size:26px;line-height:1.3;color:var(--muted)}
    .s-limits .q23-g{display:grid;place-items:center;width:58px;height:58px;border-radius:16px;border:1.5px dashed var(--ui-line-hi);background:var(--ui-bg)}
    .s-limits .lc.next .q23-g{border:1.5px solid var(--ui-line-hi);background:var(--ui-panel2)}
    .s-limits .q23-g svg{width:30px;height:30px;fill:none;stroke:var(--ui-muted);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    .s-limits .lc.next .q23-g svg{stroke:var(--ui-text)}
    .s-limits .q23-t{display:flex;flex-direction:column;align-items:flex-start;gap:6px;min-width:0}
    .s-limits .q23-t .ui-chip{font-size:24px;padding:3px 14px;color:var(--ui-text);border-color:var(--ui-line-hi)}
    .s-limits .lc.next .q23-t .ui-chip{background:var(--ui-ink);border-color:var(--ui-ink);color:var(--ui-on-ink)}
    .s-limits .q23-t span.d{font-size:28px;line-height:1.25;color:var(--muted)}
    .s-limits .q23-dot{position:absolute;left:21px;top:50px;width:16px;height:16px;border-radius:50%;background:var(--red);box-shadow:0 0 18px 3px var(--red-glow);opacity:0;z-index:2;pointer-events:none}
    .s-limits .lc.next.go .q23-dot{animation:q23run 2.6s var(--ease-io) .3s both}
    @keyframes q23run{0%{opacity:0;transform:translateY(0)}8%{opacity:1}88%{opacity:1}100%{opacity:0;transform:translateY(490px)}}
    @media (prefers-reduced-motion:reduce){
      .s-limits .lc.next ul::before{transform:none;transition:none}
      .s-limits .lc.next.go .q23-dot{animation:none}
    }
  </style>
  <p class="eyebrow mono sr"><span class="idx">23</span>Limits and perspectives</p>
  <h2 class="sr">What a real launch still needs.</h2>
  <div class="lcols">
    <article class="lc b" data-step="1">
      <p class="mono lab"><svg class="li"><use href="#i-warn"/></svg>Limits today<span class="ct">6</span></p>
      <ul>
        <li class="rv" style="--i:0"><span class="q23-g"><svg><use href="#i-server"/></svg></span><div class="q23-t"><span class="ui-chip">Local only</span><span class="d">Demonstrated on one laptop, not deployed.</span></div></li>
        <li class="rv" style="--i:1"><span class="q23-g"><svg><use href="#i-key"/></svg></span><div class="q23-t"><span class="ui-chip">No external AI key</span><span class="d">The internal models and rules do the analysis.</span></div></li>
        <li class="rv" style="--i:2"><span class="q23-g"><svg><use href="#i-chat"/></svg></span><div class="q23-t"><span class="ui-chip">Real SMS and WhatsApp</span><span class="d">Need credentials.</span></div></li>
        <li class="rv" style="--i:3"><span class="q23-g"><svg><use href="#i-lock"/></svg></span><div class="q23-t"><span class="ui-chip">Some platforms forbid automated reading</span><span class="d">This limits linking a listing to its seller.</span></div></li>
        <li class="rv" style="--i:4"><span class="q23-g"><svg><use href="#i-truck"/></svg></span><div class="q23-t"><span class="ui-chip">Carrier tracking</span><span class="d">Left out.</span></div></li>
        <li class="rv" style="--i:5"><span class="q23-g"><svg><use href="#i-photo"/></svg></span><div class="q23-t"><span class="ui-chip">Drawn screenshots</span><span class="d">An edit without metadata still reaches Revue finale.</span></div></li>
      </ul>
    </article>
    <article class="lc next b" data-step="2">
      <p class="mono lab"><svg class="li"><use href="#i-flag"/></svg>Next steps<span class="ct">6</span></p>
      <ul>
        <i class="q23-dot" aria-hidden="true"></i>
        <li class="rv" style="--i:0"><span class="q23-g"><svg><use href="#i-flag"/></svg></span><div class="q23-t"><span class="ui-chip">A pilot</span><span class="d">Declared under Law 2004-63, with a moderation team.</span></div></li>
        <li class="rv" style="--i:1"><span class="q23-g"><svg><use href="#i-doc"/></svg></span><div class="q23-t"><span class="ui-chip">Data agreements</span><span class="d">With delivery companies.</span></div></li>
        <li class="rv" style="--i:2"><span class="q23-g"><svg><use href="#i-cpu"/></svg></span><div class="q23-t"><span class="ui-chip">Better models</span><span class="d">Trained on real moderated claims.</span></div></li>
        <li class="rv" style="--i:3"><span class="q23-g"><svg><use href="#i-photo"/></svg></span><div class="q23-t"><span class="ui-chip">Real anonymised screenshots</span><span class="d">To measure and tune the evidence checks.</span></div></li>
        <li class="rv" style="--i:4"><span class="q23-g"><svg><use href="#i-users"/></svg></span><div class="q23-t"><span class="ui-chip">The usability test</span><span class="d">Written (5 tasks, SUS), not yet run.</span></div></li>
        <li class="rv" style="--i:5"><span class="q23-g"><svg><use href="#i-phone"/></svg></span><div class="q23-t"><span class="ui-chip">Publish the app</span><span class="d">Once its build is signed.</span></div></li>
      </ul>
    </article>
  </div>
  <aside class="notes">The project has limits. It is demonstrated locally and is not deployed. The demo runs without external AI keys, so the internal models and the rules do all the analysis. Real SMS and WhatsApp delivery needs credentials, carrier tracking was left out, and some platforms forbid automated reading of their pages. And the evidence benchmark uses drawn screenshots: on it, an edit saved without any metadata still reaches Revue finale, with weight zero, until a moderator looks. The next steps follow: a pilot with a declared data processing under Law 2004-63 and a moderation team, data agreements with delivery companies, models improved on real moderated claims, real anonymised screenshots to measure and tune the checks, the usability test that is written but not yet run, and publishing the app once its build is signed.</aside>
</section>
`);
