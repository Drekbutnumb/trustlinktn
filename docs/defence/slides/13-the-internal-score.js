document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-score" data-label="The internal score" data-part="2" data-time="55">
  <style>
    .s-score .formula{top:306px;width:810px}
    .s-score .fx-main{font-size:72px}
    .s-score .fx-sub{font-size:28px;margin-top:20px}
    .s-score .fx-w{margin-top:34px;padding-top:26px}
    .s-score .fx-w .lab{font-size:24px}
    .s-score .wline{display:flex;flex-wrap:wrap;align-items:center;gap:12px 10px;margin-top:20px;font-family:var(--fm);font-weight:500;font-size:28px;color:var(--soft)}
    .s-score .wline .eq{white-space:nowrap;margin-right:6px}
    .s-score .wline .eq sub{font-size:.8em}
    .s-score .wline .x{color:var(--faint)}
    .s-score .wchip{display:inline-flex;align-items:center;padding:6px 16px;border:1px solid var(--hair2);border-radius:14px;background:var(--well);color:var(--text);white-space:nowrap;line-height:1.2}
    .s-score .wchip sup{font-size:.72em;vertical-align:.5em}
    .s-score .wline .br{flex-basis:100%;height:0}
    .s-score .facts{margin-top:30px}
    .s-score .facts li{font-size:28px;line-height:1.3;padding-left:26px}
    .s-score .facts li::before{top:19px;width:12px}
    .s-score .sgraph{top:318px}
    .s-score .sg-t,.s-score .sg-g{font-size:22px}
    .s-score .sg-bar:not(.red){fill:var(--text)}
    .s-score .wbar{fill:var(--text);transition:fill .5s var(--ease)}
    .s-score[data-at="3"] .wbar,.s-score[data-at="4"] .wbar,.s-score.full .wbar{fill:var(--red)}
    .s-score .wbar.flash{animation:s-score-flash .7s var(--ease)}
    @keyframes s-score-flash{0%,45%{fill:var(--red);filter:drop-shadow(0 0 9px var(--red-glow))}}
    .s-score[data-at] .sg-bar.weak{opacity:.4}
    .s-score .plus0{fill:var(--red-text);opacity:0;font-weight:600}
    .s-score .plus0.pop{animation:s-score-plus .9s var(--ease)}
    @keyframes s-score-plus{0%{opacity:0;transform:translateY(10px)}25%{opacity:1}75%{opacity:1}100%{opacity:0;transform:translateY(-12px)}}
    .s-score .late{transition:opacity .4s var(--ease),transform .75s cubic-bezier(.3,1.45,.5,1)}
    .s-score .late.is-off{opacity:0;transform:translateY(-120px)}
    .s-score .sg-bar.late{transform-box:fill-box;transform-origin:left center}
    .s-score .sg-bar.late.is-off{transform:scaleX(0)}
    .s-score .sg-hull.late.is-off{transform:none}
    .s-score .lbl-a1{transition:opacity .4s var(--ease)}
    .s-score .lbl-a0{transition:opacity .4s var(--ease)}
    .s-score .lbl-a1.is-off,.s-score .lbl-a0.is-on{opacity:0}
    .s-score .cnt{position:absolute;left:960px;top:276px;display:inline-flex;align-items:center;gap:10px;padding:3px 16px;border:1px solid var(--hair2);border-radius:999px;background:var(--well);font-size:24px;letter-spacing:0;color:var(--soft);white-space:nowrap}
    .s-score .cnt b{font-weight:500;color:var(--text);display:inline-block;min-width:.7em;text-align:center;transition:color .3s}
    .s-score .cnt b.pulse{color:var(--red-text)}
    .s-score .cnt .sp{color:var(--faint)}
    .s-score.hold .sg-curve.on .sg-line{stroke-dashoffset:1;transition:none}
    .s-score.hold .sg-curve.on .sg-drop,.s-score.hold .sg-curve.on .sg-mark{opacity:0;transition:none}
    .s-score.hold .sg-curve.on .sg-seg{opacity:0}
    .s-score.hold .tiers.b.on{opacity:0}
    .s-score .tiers{top:850px}
    .s-score .tiers .lab{font-size:24px;color:var(--soft)}
    .s-score .tiers .ui-chips{margin-top:14px;gap:8px;flex-wrap:nowrap}
    .s-score .tiers .ui-tier{font-size:22px;padding:4px 13px;background:transparent}
    .s-score .tiers .ui-tier.hot{background:var(--red)}
    .s-score .tiers .ui-tier.lead{border-style:dashed}
  </style>
  <p class="eyebrow mono sr"><span class="idx">13</span>The internal score</p>
  <h2 class="sr">A score that linked accounts cannot push up.</h2>
  <div class="formula sr">
    <p class="fx-main" aria-label="S equals 100 times one minus e to the power minus the sum of W g over k">S = 100 × (1 − e<sup>−ΣW<sub>g</sub> / k</sup>)</p>
    <p class="fx-sub mono">W<sub>g</sub> = the strongest claim of group g <span>·</span> k = 2</p>
    <div class="fx-w">
      <p class="mono lab">Weight of one reviewed claim</p>
      <p class="wline" aria-label="w i equals type times evidence times 0.5 plus credibility times outcome times 2 to the power minus age over half-life">
        <span class="eq">w<sub>i</sub> =</span><span class="wchip">type</span><span class="x">×</span><span class="wchip">evidence</span><span class="x">×</span><span class="wchip">0.5 + credibility</span><span class="br"></span><span class="x">×</span><span class="wchip">outcome</span><span class="x">×</span><span class="wchip">2<sup>−age / half-life</sup></span>
      </p>
      <ul class="facts">
        <li>Only moderator-reviewed claims count. <strong>Algorithm v2</strong>, half-life 365 days.</li>
      </ul>
    </div>
  </div>
  <p class="cnt mono b" data-step="2" aria-label="Claims from 3 to 6, still 3 groups"><span>claims 3 →</span><b class="cn">6</b><span class="sp">·</span><span>groups 3</span></p>
  <svg class="sgraph" viewBox="0 0 840 520" role="img" aria-label="Six reviewed claims from three independence groups: each group keeps only its strongest claim; the sum goes into a saturation curve that approaches 100 without passing it.">
    <g class="sg-claims b" data-step="1">
      <rect class="sg-hull late" x="34" y="44" width="52" height="204" rx="26"/>
      <text class="sg-g lbl-a0" x="60" y="276" text-anchor="middle">A</text>
      <text class="sg-g lbl-a1" x="4" y="276" text-anchor="start">A · linked</text>
      <circle class="sg-ring" cx="60" cy="330" r="24"/><text class="sg-g" x="60" y="378" text-anchor="middle">B</text>
      <circle class="sg-ring" cx="60" cy="430" r="24"/><text class="sg-g" x="60" y="478" text-anchor="middle">C</text>
      <circle class="sg-dot late" cx="60" cy="72" r="9"/><circle class="sg-dot" cx="60" cy="118" r="9"/><circle class="sg-dot late" cx="60" cy="164" r="9"/><circle class="sg-dot late" cx="60" cy="210" r="9"/>
      <circle class="sg-dot" cx="60" cy="330" r="9"/><circle class="sg-dot" cx="60" cy="430" r="9"/>
      <rect class="sg-bar weak late" x="96" y="68" width="56" height="8" rx="4"/><rect class="sg-bar" x="96" y="114" width="104" height="8" rx="4"/><rect class="sg-bar weak late" x="96" y="160" width="38" height="8" rx="4"/><rect class="sg-bar weak late" x="96" y="206" width="72" height="8" rx="4"/>
      <rect class="sg-bar" x="96" y="326" width="80" height="8" rx="4"/><rect class="sg-bar" x="96" y="426" width="48" height="8" rx="4"/>
      <text class="sg-t sg-v" x="96" y="40">w<tspan dy="6" font-size="22">i</tspan></text>
    </g>
    <g class="sg-max b" data-step="2">
      <rect class="gate" x="226" y="36" width="22" height="430" rx="11"/><circle class="gate-core" cx="237" cy="250" r="4"/>
      <text class="sg-t" x="237" y="24" text-anchor="middle">max per group</text>
      <path class="sg-w" pathLength="1" d="M200 118 H226"/><path class="sg-w" pathLength="1" d="M176 330 H226"/><path class="sg-w" pathLength="1" d="M144 430 H226"/>
      <rect class="sg-bar wbar wa" x="262" y="114" width="104" height="8" rx="4"/><text class="sg-t plus0" x="378" y="125">+0</text><text class="sg-t sg-v" x="262" y="104">W<tspan dy="6" font-size="22">A</tspan></text>
      <rect class="sg-bar wbar" x="262" y="326" width="80" height="8" rx="4"/><text class="sg-t sg-v" x="262" y="316">W<tspan dy="6" font-size="22">B</tspan></text>
      <rect class="sg-bar wbar" x="262" y="426" width="48" height="8" rx="4"/><text class="sg-t sg-v" x="262" y="416">W<tspan dy="6" font-size="22">C</tspan></text>
    </g>
    <g class="sg-axes">
      <path class="sg-axis" d="M470 60 V470 H830"/>
      <path class="sg-asym" d="M470 70 H830"/>
      <text class="sg-t" x="828" y="62" text-anchor="end">100, never passed</text>
      <text class="sg-t" x="456" y="76" text-anchor="end">S</text>
      <text class="sg-t sg-v" x="828" y="500" text-anchor="end">Σ W<tspan dy="6" font-size="22">g</tspan></text>
      <text class="sg-t" x="460" y="476" text-anchor="end">0</text>
    </g>
    <g class="sg-curve b" data-step="3">
      <rect class="sg-seg" x="470" y="462" width="104" height="16" rx="3"/><rect class="sg-seg" x="576" y="462" width="80" height="16" rx="3"/><rect class="sg-seg" x="658" y="462" width="48" height="16" rx="3"/>
      <path class="sg-line" pathLength="1" d="M470 470 L487.5 423 L505 381.5 L522.5 344.9 L540 312.6 L557.5 284.1 L575 258.9 L592.5 236.8 L610 217.2 L627.5 199.9 L645 184.6 L662.5 171.2 L680 159.2 L697.5 148.8 L715 139.5 L732.5 131.4 L750 124.1 L767.5 117.8 L785 112.2 L802.5 107.2 L820 102.8"/>
      <path class="sg-drop" d="M706 470 V144 M706 144 H470"/>
      <circle class="sg-mark" cx="706" cy="144" r="9"/>
    </g>
  </svg>
  <div class="tiers b ui" data-step="4">
    <p class="mono lab"><svg class="li"><use href="#i-lock"/></svg>No API returns the number. The public sees tiers:</p>
    <div class="ui-chips"><span class="ui-tier" data-tier="none">Aucun signalement</span><span class="ui-tier" data-tier="review">En examen</span><span class="ui-tier" data-tier="final">En examen final</span><span class="ui-tier" data-tier="single">Un signalement</span><span class="ui-tier" data-tier="multiple">Plusieurs signalements</span><span class="ui-tier hot" data-tier="corroborated">Corroborés</span><span class="ui-tier" data-tier="disputed">Contesté</span><span class="ui-tier" data-tier="resolved">Résolu à l'amiable</span></div>
  </div>
  <aside class="notes">The proposal asks for a weighted, corroboration-based score. Each reviewed claim gets a weight from its type, its evidence level, the reporter's credibility, its outcome and its age. Then the key idea: reporters linked by an identity group, a device, the same evidence file, a near-identical photo, or one network address shared by at most five accounts, form one independence group, and each group counts once, with its strongest claim. Ten claims from one group weigh no more than its best one. The sum goes into a saturation curve, so the score comes close to one hundred but never passes it. While a watcher alert for a spike or new accounts filing together is open, the top tier Corroborés is not proposed. No API returns this number. The public sees only tiers that describe the evidence.</aside>
</section>
`);
(() => {
  const slide = document.currentScript.previousElementSibling;
  const $ = (s) => slide.querySelector(s);
  const $$ = (s) => [...slide.querySelectorAll(s)];
  const lateDots = $$(".sg-claims circle.late");
  const lateBars = $$(".sg-claims rect.sg-bar.late");
  const hull = $(".sg-hull.late");
  const lblA0 = $(".lbl-a0");
  const lblA1 = $(".lbl-a1");
  const wa = $(".wbar.wa");
  const cn = $(".cn");
  const plus = $(".plus0");
  const falls = [0, 1, 2].map((i) => [lateDots[i], lateBars[i]]);
  const setOff = (el, off) => el.classList.toggle("is-off", off);
  const pulse = () => {
    wa.classList.remove("flash");
    void wa.getBoundingClientRect();
    wa.classList.add("flash");
    plus.classList.remove("pop");
    void plus.getBoundingClientRect();
    plus.classList.add("pop");
    cn.classList.add("pulse");
    setTimeout(() => cn.classList.remove("pulse"), 420);
  };
  TLUI.seq(slide, [
    null,
    null,
    {
      settle(on) {
        slide.classList.remove("hold");
        falls.forEach(([d, b]) => { setOff(d, !on); setOff(b, !on); });
        setOff(hull, !on);
        lblA0.classList.toggle("is-on", on);
        setOff(lblA1, !on);
        wa.classList.remove("flash");
        plus.classList.remove("pop");
        cn.textContent = on ? "6" : "3";
      },
      async play(ctx) {
        slide.classList.add("hold");
        if (!(await ctx.wait(1000))) return;
        for (let i = 0; i < falls.length; i += 1) {
          setOff(falls[i][0], false);
          setOff(falls[i][1], false);
          if (i === 0) {
            setOff(hull, false);
            lblA0.classList.add("is-on");
            setOff(lblA1, false);
          }
          cn.textContent = String(4 + i);
          pulse();
          if (!(await ctx.wait(650))) return;
        }
        slide.classList.remove("hold");
      },
    },
    null,
    null,
  ]);
})();
