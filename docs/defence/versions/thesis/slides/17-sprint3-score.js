Deck.slide({
  id: "sprint3score",
  title: "Sprint 3: the trust score and the public tiers",
  part: "6 · Contributions",
  time: 50,
  notes: `The proposal asks for a weighted, corroboration-based score. It is a pure, versioned function, now v2, and only claims reviewed by a moderator count. The weight of a claim is its type weight, times the factor of its best evidence level, times one half plus the reporter's credibility, times the outcome weight, times a decay with a half-life of 365 days, halved once the claim is resolved.

Then the answer to the second technical question. Reporters linked by any of six reasons form one independence group: the same identity group, device or evidence file, a near-identical photo, the same network address within thirty days, or accounts created on one address within twenty-four hours. Each group counts once, with its strongest claim; ten claims from one group weigh no more than its best one. The sum goes into a saturation curve, so the score approaches one hundred without passing it.

The score stays on the staff pages. The public sees a tier that describes the evidence; "Corroborés" needs two independent groups and a score of forty, is held while an abuse alert is open, and is shown only after a moderator confirmed it.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>§ 6</b>Contributions · Sprint 3</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>A weighted, corroboration-based score that linked accounts cannot push up; the public sees only tiers.</h2>
    <div class="cols-3-2 fill">
      <div class="stack">
        <div class="formula" data-build="1">
          <p class="fx"><i>w<sub>i</sub></i> = <i>t<sub>i</sub></i> · <i>s<sub>i</sub></i> · (0.5 + <i>c<sub>i</sub></i>) · <i>o<sub>i</sub></i> · 2<sup>−<i>a<sub>i</sub></i> / <i>h<sub>i</sub></i></sup></p>
          <p class="fx"><i>S</i> = 100 · (1 − e<sup>−Σ<sub>g</sub> <i>W<sub>g</sub></i> / <i>k</i></sup>), &nbsp; <i>W<sub>g</sub></i> = max<sub><i>i</i>∈<i>g</i></sub> <i>w<sub>i</sub></i>, &nbsp; <i>k</i> = 2</p>
          <p class="where"><i>t</i> type weight · <i>s</i> evidence level 0.6 / 0.8 / 1.0 · <i>c</i> reporter credibility in [0, 1] · <i>o</i> outcome weight (1.0 waiting, 0.6 answered, 0.2 “resolved: refunded”) · <i>a</i> age in days, <i>h</i> half-life 365 days, halved once resolved · algorithm v2</p>
        </div>
        <dl class="kv" data-build="2">
          <div><dt>One group</dt><dd>Reporters linked by the same identity group, device or evidence file, a near-identical photo, one network address within 30 days, or accounts created together within 24 h (network reasons only when ≤ 5 accounts).</dd></div>
          <div><dt>Tiers</dt><dd><ul class="tiers"><li>Aucun signalement</li><li>En examen</li><li>En examen final</li><li>Un signalement</li><li>Plusieurs signalements</li><li class="hot">Corroborés</li><li>Contesté</li><li>Résolu à l'amiable</li></ul></dd></div>
        </dl>
      </div>
      <figure class="fig cover" data-build="3">
        <div class="img"><img src="../../../report/figures/screens/c4-score-groups.png" data-dark="../../../report/figures/screens/c4-score-groups-dark.png" alt="The staff-only part Score interne of a claim against the invented store Gold Phones Ariana: score 50.73, tier Plusieurs signalements, 2 independent reporters, 4 reviews, and the open alert Comptes récents en série that holds the tier Corroborés; below, the five factors of each claim and the two independence groups."></div>
        <figcaption><b>Fig. 12</b> · The internal score of a target, staff only: 4 reviewed claims, 2 independence groups, and an open alert that holds “Corroborés”. <span class="r">Report, Fig. 4.10, Table 4.4</span></figcaption>
      </figure>
    </div>
    <footer class="foot"><span class="cite">“Corroborés”: ≥ 2 independent groups and score ≥ 40, kept until under 30, confirmed by a moderator</span><span class="ref">Report, §4.1 Trust Score and Public Tiers</span></footer>
  `,
});
