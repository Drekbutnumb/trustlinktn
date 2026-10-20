(() => {
  const F = window.Fig;
  const W = 974;
  const H = 560;
  const px = F.scale(0, 6, 80, 940);
  const py = F.scale(0, 100, 470, 40);
  const S = (x) => 100 * (1 - Math.exp(-x / 2));
  const pts = [];
  for (let x = 0; x <= 6.0001; x += 0.1) pts.push(`${F.r(px(x))},${F.r(py(S(x)))}`);
  const yTicks = [0, 25, 50, 75, 100].map((v) => `${F.line(80, py(v), 940, py(v), "grid")}${F.text(64, py(v) + 7, String(v), "tick", { "text-anchor": "end" })}`).join("");
  const xTicks = [0, 1, 2, 3, 4, 5, 6].map((v) => F.text(px(v), 504, String(v), "tick", { "text-anchor": "middle" })).join("");
  const svg = `
    <g data-build="1">
      ${yTicks}
      ${F.line(80, 470, 940, 470, "axis")}
      ${F.line(80, 40, 80, 470, "axis")}
      ${xTicks}
      ${F.text(940, 540, "ΣWg · the strongest claim of each independent group, summed", "k", { "text-anchor": "end" })}
      ${F.text(80, 24, "S · internal score", "k")}
    </g>
    <polyline data-build="2" class="line red draw" pathLength="1" points="${pts.join(" ")}"/>
    <g data-build="3">
      ${F.line(80, py(100), 940, py(100), "dash")}
      ${F.text(940, py(100) - 10, "100, never passed", "tick", { "text-anchor": "end" })}
      ${F.line(80, py(40), 940, py(40), "dash")}
      ${F.text(940, py(40) - 10, "Corroborés from 40", "val red", { "text-anchor": "end" })}
      ${F.text(940, py(40) + 30, "with at least 2 independent groups", "val red", { "text-anchor": "end" })}
      ${F.line(80, py(30), 940, py(30), "dash")}
      ${F.text(940, py(30) + 30, "kept until the score falls under 30", "tick", { "text-anchor": "end" })}
    </g>`;

  Deck.slide({
    id: "score",
    class: "s-score",
    title: "The internal score",
    part: "Inside the platform",
    time: 50,
    notes: `The proposal asks for a weighted, corroboration-based score. Each reviewed claim gets a weight from its type, its evidence level, the reporter's credibility, its outcome and its age.

Then the key idea. Reporters linked by an identity group, a device, the same evidence file, a near-identical photo, or one network address shared by at most five accounts, form one independence group, and each group counts once, with its strongest claim. Ten claims from one group weigh no more than its best one.

The sum goes into this saturation curve, so the score comes close to one hundred but never passes it. The tier Corroborés needs a score of forty and at least two independent groups, and stays until the score falls under thirty.

No API returns this number. The public sees only tiers that describe the evidence.`,
    html: String.raw`
      <header class="mast"><span><b class="n">12</b>The internal score</span><span class="brand">TrustLink<b>TN</b></span></header>
      <h2 class="head">A score that linked accounts <em>cannot push up</em>.</h2>
      <div class="g fill">
        <div class="c5 stack sm">
          <p class="formula" data-build="1">S = 100 × (1 − e<sup>−ΣW<sub>g</sub> / k</sup>)</p>
          <p class="fw" data-build="1">W<sub>g</sub> = max w<sub>i</sub> of group g · k = 2<br>w<sub>i</sub> = type × evidence × (0.5 + credibility)<br>&nbsp;&nbsp;&nbsp;&nbsp;× outcome × 2<sup>−age / half-life</sup></p>
          <ol class="facts tight" data-build="2">
            <li><span class="k">01</span><div><p>Only claims reviewed by a moderator count.</p></div></li>
            <li><span class="k">02</span><div><p><b>One independence group:</b> reporters linked by an identity group, a device, a file, a near-identical photo or one network address.</p></div></li>
            <li><span class="k">03</span><div><p>Half-life 365 days, halved once resolved. Algorithm v2.</p></div></li>
          </ol>
          <div data-build="3">
            <p class="cap" style="margin-bottom:12px">The public sees tiers, never the number</p>
            <ul class="tiers"><li>Aucun signalement</li><li>En examen</li><li>En examen final</li><li>Un signalement</li><li>Plusieurs signalements</li><li class="hot">Corroborés</li><li>Contesté</li><li>Résolu à l'amiable</li></ul>
          </div>
        </div>
        <div class="fig c7">
          <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="The saturation curve of the internal score: S rises quickly with the sum of the strongest claims of each independent group, approaches 100 and never passes it; the tier Corroborés starts at 40 and stays until the score falls under 30.">
            ${svg}
          </svg>
        </div>
      </div>
      <p class="src"><span>Source: report, Chapter 4 · The internal score; Table 4.4 · Public tiers and their conditions</span><span>Staff pages only</span></p>
    `,
  });
})();
