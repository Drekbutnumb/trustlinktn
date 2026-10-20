Deck.slide({
  id: "life",
  class: "s-flow",
  title: "The life of a claim",
  part: "Act III · The claim",
  time: 55,
  notes: `What happens to the claim once it is sent. It branches, like the code.

The claim is filed privately, with at least one photo. Automatic proof checks run: is the reported store in the files, do the dates agree, is the amount there, was a file reused. If the required checks pass, the dispute goes public as Non vérifié, with weight zero in the score. If stricter conditions also hold, the AI fast-track publishes it as Revue finale, also with weight zero. A Non vérifié dispute never moves to Revue finale.

Both branches meet at the moderator, who must confirm that the store appears in the evidence. Only then does the dispute become Vérifié par un modérateur and count in the score.

From publication, the right of reply opens: the store answers with proof, up to three turns of ten days each; entries are never edited or deleted. The outcome is a fact, such as resolved: refunded, and either side can appeal once, within seven days, to another moderator.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Act III</span>The life of a claim</p>
    <h2>From a photo to a fact.</h2>
    <figure class="chart fill">
      <svg viewBox="0 0 1696 600" role="img" aria-label="A claim is filed privately with a photo, passes automatic proof checks, becomes public as Non vérifié or, by the AI fast-track, as Revue finale, both with weight 0, and counts in the score only once a moderator confirms it as Vérifié par un modérateur.">
        <g class="nd" data-build="1">
          <rect x="0" y="150" width="300" height="200" rx="18"/>
          <text class="k" x="24" y="192">01 · FILED</text>
          <text class="t" x="24" y="240">Claim filed</text>
          <text class="s" x="24" y="286">A story and its evidence,</text>
          <text class="s" x="24" y="318">at least one photo.</text>
        </g>
        <g data-build="2">
          <path class="wire" d="M300 250 H346"/><polygon class="arrow" points="346,242 360,250 346,258"/>
        </g>
        <g class="nd" data-build="2">
          <rect x="360" y="136" width="320" height="228" rx="18"/>
          <text class="k" x="384" y="180">02 · AUTOMATIC</text>
          <text class="t" x="384" y="226">Proof checks</text>
          <rect class="tagbox" x="384" y="250" width="104" height="38" rx="19"/><text class="tag" x="436" y="276" text-anchor="middle">target</text>
          <rect class="tagbox" x="500" y="250" width="86" height="38" rx="19"/><text class="tag" x="543" y="276" text-anchor="middle">date</text>
          <rect class="tagbox" x="384" y="300" width="112" height="38" rx="19"/><text class="tag" x="440" y="326" text-anchor="middle">amount</text>
          <rect class="tagbox" x="508" y="300" width="148" height="38" rx="19"/><text class="tag" x="582" y="326" text-anchor="middle">reused file</text>
        </g>
        <g data-build="3">
          <path class="wire" d="M680 250 C720 250 720 120 746 120"/><polygon class="arrow" points="746,112 760,120 746,128"/>
        </g>
        <g class="nd" data-build="3">
          <rect x="760" y="30" width="380" height="180" rx="18"/>
          <text class="k" x="784" y="68">03a · PUBLIC STATE</text>
          <text class="t" x="784" y="114">Non vérifié</text>
          <text class="s" x="784" y="156">The required checks passed.</text>
          <text class="s" x="784" y="188">Masked copies only.</text>
        </g>
        <g data-build="4">
          <path class="wire" d="M680 250 C720 250 720 380 746 380"/><polygon class="arrow" points="746,372 760,380 746,388"/>
        </g>
        <g class="nd" data-build="4">
          <rect x="760" y="290" width="380" height="180" rx="18"/>
          <text class="k" x="784" y="328">03b · AI FAST-TRACK</text>
          <text class="t" x="784" y="374">Revue finale</text>
          <text class="s" x="784" y="416">Stricter checks.</text>
          <text class="s" x="784" y="448">Never after Non vérifié.</text>
        </g>
        <g data-build="5">
          <path class="wire red" d="M1140 120 C1180 120 1180 250 1206 250"/>
          <path class="wire red" d="M1140 380 C1180 380 1180 250 1206 250"/>
          <polygon class="arrow red" points="1206,241 1220,250 1206,259"/>
        </g>
        <g class="nd final" data-build="5">
          <rect x="1220" y="130" width="476" height="240" rx="18"/>
          <text class="k red" x="1244" y="172">04 · A MODERATOR CONFIRMS</text>
          <text class="t" x="1244" y="222">Vérifié par</text>
          <text class="t" x="1244" y="268">un modérateur</text>
          <text class="s" x="1244" y="314">The store appears in the evidence.</text>
          <text class="s" x="1244" y="346">Only now it counts in the score.</text>
        </g>
        <g data-build="1">
          <text class="who" x="0" y="528">PRIVATE · THE REPORTER AND STAFF</text>
          <path class="wire" d="M0 548 H680"/>
        </g>
        <g data-build="3">
          <text class="w0" x="760" y="528">PUBLIC · WEIGHT 0 · MASKED</text>
          <path class="wire" d="M760 548 H1140"/>
        </g>
        <g data-build="5">
          <text class="w1" x="1696" y="528" text-anchor="end">COUNTS IN THE SCORE</text>
          <path class="wire red" d="M1220 548 H1696"/>
        </g>
      </svg>
    </figure>
    <div class="reply" data-build="6">
      <span class="k">05 · Right of reply</span>
      <div><h4>The store answers with proof</h4><p>3 turns of 10 days each; entries never edited or deleted</p></div>
      <div><h4>The outcome is a fact</h4><p>"resolved: refunded", never won or lost</p></div>
      <div><h4>An appeal, once</h4><p>within 7 days, to another moderator</p></div>
    </div>
  `,
});
