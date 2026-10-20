document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-score" data-label="The internal score" data-part="2" data-time="55">
  <p class="eyebrow mono sr"><span class="idx">13</span>The internal score</p>
  <h2 class="sr">A score that linked accounts cannot push up.</h2>
  <div class="formula sr">
    <p class="fx-main" aria-label="S equals 100 times one minus e to the power minus the sum of W g over k">S = 100 × (1 − e<sup>−ΣW<sub>g</sub> / k</sup>)</p>
    <p class="fx-sub mono">W<sub>g</sub> = the strongest claim of group g <span>·</span> k = 2</p>
    <div class="fx-w">
      <p class="mono lab">Weight of one reviewed claim</p>
      <p class="fx-wi">w<sub>i</sub> = type × evidence × (0.5 + credibility)<br>&nbsp;&nbsp;&nbsp;&nbsp;× outcome × 2<sup>−age / half-life</sup></p>
      <ul class="facts">
        <li>Only claims reviewed by a moderator count.</li>
        <li>Reporters linked by an identity group, a device, a file, a near-identical photo or one network address form <strong>one independence group</strong>.</li>
        <li>Half-life 365 days, halved once settled. Algorithm v2.</li>
      </ul>
    </div>
  </div>
  <svg class="sgraph" viewBox="0 0 840 520" role="img" aria-label="Six reviewed claims from three independence groups: each group keeps only its strongest claim; the sum goes into a saturation curve that approaches 100 without passing it.">
    <g class="sg-claims b" data-step="1">
      <rect class="sg-hull" x="34" y="44" width="52" height="204" rx="26"/>
      <text class="sg-g" x="60" y="276" text-anchor="middle">A · linked</text>
      <circle class="sg-ring" cx="60" cy="330" r="24"/><text class="sg-g" x="60" y="378" text-anchor="middle">B</text>
      <circle class="sg-ring" cx="60" cy="430" r="24"/><text class="sg-g" x="60" y="478" text-anchor="middle">C</text>
      <circle class="sg-dot" cx="60" cy="72" r="9"/><circle class="sg-dot" cx="60" cy="118" r="9"/><circle class="sg-dot" cx="60" cy="164" r="9"/><circle class="sg-dot" cx="60" cy="210" r="9"/>
      <circle class="sg-dot" cx="60" cy="330" r="9"/><circle class="sg-dot" cx="60" cy="430" r="9"/>
      <rect class="sg-bar weak" x="96" y="68" width="56" height="8" rx="4"/><rect class="sg-bar" x="96" y="114" width="104" height="8" rx="4"/><rect class="sg-bar weak" x="96" y="160" width="38" height="8" rx="4"/><rect class="sg-bar weak" x="96" y="206" width="72" height="8" rx="4"/>
      <rect class="sg-bar" x="96" y="326" width="80" height="8" rx="4"/><rect class="sg-bar" x="96" y="426" width="48" height="8" rx="4"/>
      <text class="sg-t sg-v" x="96" y="40">w<tspan dy="6" font-size="22">i</tspan></text>
    </g>
    <g class="sg-max b" data-step="2">
      <rect class="gate" x="226" y="36" width="22" height="430" rx="11"/><circle class="gate-core" cx="237" cy="250" r="4"/>
      <text class="sg-t" x="237" y="24" text-anchor="middle">max per group</text>
      <path class="sg-w" pathLength="1" d="M200 118 H226"/><path class="sg-w" pathLength="1" d="M176 330 H226"/><path class="sg-w" pathLength="1" d="M144 430 H226"/>
      <rect class="sg-bar red" x="262" y="114" width="104" height="8" rx="4"/><text class="sg-t sg-v" x="262" y="104">W<tspan dy="6" font-size="22">A</tspan></text>
      <rect class="sg-bar red" x="262" y="326" width="80" height="8" rx="4"/><text class="sg-t sg-v" x="262" y="316">W<tspan dy="6" font-size="22">B</tspan></text>
      <rect class="sg-bar red" x="262" y="426" width="48" height="8" rx="4"/><text class="sg-t sg-v" x="262" y="416">W<tspan dy="6" font-size="22">C</tspan></text>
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
  <div class="tiers b" data-step="4">
    <p class="mono lab"><svg class="li"><use href="#i-lock"/></svg>No API returns the number. The public sees tiers that describe the evidence:</p>
    <ul><li>Aucun signalement</li><li>En examen</li><li>En examen final</li><li>Un signalement</li><li>Plusieurs signalements</li><li class="hot">Corroborés</li><li>Contesté</li><li>Résolu à l'amiable</li></ul>
  </div>
  <aside class="notes">The proposal asks for a weighted, corroboration-based score. Each reviewed claim gets a weight from its type, its evidence level, the reporter's credibility, its outcome and its age. Then the key idea: reporters linked by an identity group, a device, the same evidence file, a near-identical photo, or one network address shared by at most five accounts, form one independence group, and each group counts once, with its strongest claim. Ten claims from one group weigh no more than its best one. The sum goes into a saturation curve, so the score comes close to one hundred but never passes it. While a watcher alert for a spike or new accounts filing together is open, the top tier Corroborés is not proposed. No API returns this number. The public sees only tiers that describe the evidence.</aside>
</section>
`);
