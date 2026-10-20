Deck.slide({
  id: "fasttrack",
  class: "s-fast",
  title: "The fast-track rule",
  part: "The claim pipeline",
  time: 75,
  notes: `The decision, as the code makes it. The worker receives claim.submitted from the outbox and waits for the images, ten minutes at most. It runs the twelve checks and computes the confidence; a claim without a type first gets one from the router, at medium risk.

A claim is fast-tracked to Revue finale when its confidence is at least 0.9, the five required checks passed, no blocking check failed, no image is still being processed, no moderator asked for more evidence or opened the case in the last thirty minutes, and, when the external model read the screenshots, it read all of them and agrees. The system then publishes the claim with a case number and a reply window, notifies both sides and writes an audit row marked as written by the AI.

When only the confidence, a blocking check or the external model falls short, or the fast-track is off, the claim is published as Non vérifié, also with weight zero. Otherwise, when a required check failed or could not run, or a moderator holds the case, it stays private for a moderator.

Both public states carry no weight. A Non vérifié dispute never moves to Revue finale, and a claim whose checks a moderator re-ran is never fast-tracked. Only the moderator's confirmation makes it Vérifié par un modérateur, the only state that counts in the score.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">09</span>The claim pipeline · 3 of 3</p>
    <h2>The fast-track publishes with weight 0. Only a moderator gives weight.</h2>
    <div class="cols-2-1 fill">
      <figure class="bp fill">
        <svg viewBox="0 0 1110 700" preserveAspectRatio="xMidYMin meet" role="img" aria-label="Flowchart of the fast-track rule: after the images and the twelve checks, a claim goes to Revue finale when every condition holds, to Non vérifié when only the confidence, a blocking check or the external model falls short, and stays private otherwise; a moderator then confirms or pulls back.">
          <defs><marker id="ft-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="ah" d="M0 0L10 5L0 10z"/></marker><marker id="ft-ahr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path class="ahr" d="M0 0L10 5L0 10z"/></marker></defs>
          <g data-build="1">
            <rect class="box" x="0" y="0" width="480" height="90"/><text class="t" x="20" y="38">claim.submitted</text><text class="s" x="20" y="70">waits for the images, 10 min at most</text>
            <path class="wire draw" pathLength="1" d="M240 90 V126" marker-end="url(#ft-ah)"/>
            <rect class="box" x="0" y="130" width="480" height="90"/><text class="t" x="20" y="168">twelve checks → confidence</text><text class="s" x="20" y="200">no type? the router asks claim_type</text>
            <path class="wire draw" pathLength="1" d="M240 220 V256" marker-end="url(#ft-ah)"/>
          </g>
          <g data-build="2">
            <rect class="box red" x="0" y="260" width="480" height="262"/><text class="lab" x="20" y="292">all of these hold?</text>
            <text class="body" x="20" y="328">confidence ≥ 0.9</text>
            <text class="body" x="20" y="360">the 5 required checks passed</text>
            <text class="body" x="20" y="392">no blocking check failed</text>
            <text class="body" x="20" y="424">no image still being processed</text>
            <text class="body" x="20" y="456">no moderator hold in the last 30 min</text>
            <text class="body" x="20" y="488">external model, when used, agrees</text>
          </g>
          <g data-build="3">
            <path class="wire live draw" pathLength="1" d="M480 330 H550 V195 H596" marker-end="url(#ft-ahr)"/><text class="s" x="492" y="320">yes</text>
            <rect class="box red" x="600" y="130" width="480" height="130"/><text class="t" x="620" y="168">Revue finale · weight 0</text><text class="s" x="620" y="198">case number · reply window</text><text class="s" x="620" y="224">both sides notified</text><text class="s" x="620" y="250">audit row: written by the AI</text>
          </g>
          <g data-build="4">
            <path class="wire draw" pathLength="1" d="M480 420 H550 V355 H596" marker-end="url(#ft-ah)"/><text class="s" x="484" y="410">short</text>
            <rect class="box" x="600" y="290" width="480" height="130"/><text class="t" x="620" y="328">Non vérifié · weight 0</text><text class="s" x="620" y="358">only the confidence, a blocking</text><text class="s" x="620" y="384">check or the external model short,</text><text class="s" x="620" y="410">or the fast-track is off</text>
            <path class="wire draw" pathLength="1" d="M240 522 V556" marker-end="url(#ft-ah)"/>
            <rect class="box dim" x="0" y="560" width="480" height="90"/><text class="t" x="20" y="598">stays private</text><text class="s" x="20" y="630">a required check failed, or a hold</text>
          </g>
          <g data-build="5">
            <path class="wire draw" pathLength="1" d="M1080 195 H1095 V476" marker-end="url(#ft-ah)"/><path class="wire draw" pathLength="1" d="M1080 355 H1095"/>
            <rect class="box" x="600" y="480" width="480" height="200"/><text class="lab" x="620" y="508">a moderator decides</text>
            <text class="t" x="620" y="544">Confirmer</text><text class="s" x="620" y="572">→ Vérifié par un modérateur</text><text class="s" x="620" y="600">now it counts in the score</text>
            <text class="t" x="620" y="640">Retirer</text><text class="s" x="620" y="668">→ private again, with a reason</text>
          </g>
        </svg>
      </figure>
      <div class="stack sm">
        <div class="states" style="grid-template-columns:1fr">
          <article class="card" data-build="3"><h4>Non vérifié</h4><p>The automatic proof checks passed.</p><p class="w">weight 0</p></article>
          <article class="card" data-build="3"><h4>Revue finale</h4><p>The AI fast-track, stricter checks. Never after Non vérifié.</p><p class="w">weight 0</p></article>
          <article class="card accent" data-build="5"><h4>Vérifié par un modérateur</h4><p>The store appears in the evidence, confirmed by a person.</p><p class="w">counts in the score</p></article>
        </div>
        <p class="note" data-build="5"><b>AI never gates publishing.</b> A claim whose checks a moderator re-ran is never fast-tracked.</p>
      </div>
    </div>
  `,
});
