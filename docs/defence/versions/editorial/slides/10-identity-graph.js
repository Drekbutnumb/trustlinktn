(() => {
  const F = window.Fig;
  const box = (x, y, w, h, t1, t2, cls, build, delay) => `
    <g data-build="${build}"${delay ? ` data-build-delay="${delay}"` : ""}>
      ${F.rect(x, y, w, h, `box${cls ? " " + cls : ""}`, { rx: 12 })}
      ${F.text(x + w / 2, y + 34, t1, cls === "red" ? "disp" : "lab b", { "text-anchor": "middle" })}
      ${F.text(x + w / 2, y + 64, t2, "tick", { "text-anchor": "middle" })}
    </g>`;
  const svg = `
    ${F.rect(6, 14, 962, 486, "none", { rx: 40, stroke: "var(--line-2)", "stroke-width": 1.5, "stroke-dasharray": "10 10" })}
    ${F.rect(196, 6, 582, 26, "", { style: "fill:var(--bg)" })}
    ${F.text(487, 24, "One cluster: identifiers joined by proof", "k", { "text-anchor": "middle" })}
    ${box(312, 250, 350, 90, "BestDeals · TikTok", "@bestdeals.tn.demo", "red", 1)}
    <path data-build="1" class="wire draw" pathLength="1" d="M312 272 C 262 272, 262 80, 300 80"/>
    ${box(20, 40, 280, 80, "Former handle", "@bestdeals.demo", "", 1, 500)}
    ${F.text(160, 180, "same account id", "tick", { "text-anchor": "middle", "data-build": 1 })}
    <path data-build="2" class="wire draw" pathLength="1" d="M662 272 C 712 272, 712 80, 674 80"/>
    ${box(674, 40, 280, 80, "Chat number", "+216 •• ••• •01", "", 2)}
    ${F.text(730, 172, "number in", "tick", { "data-build": 2 })}
    ${F.text(730, 198, "the evidence", "tick", { "data-build": 2 })}
    <path data-build="2" data-build-delay="620" class="wire draw" pathLength="1" d="M662 318 C 712 318, 712 440, 674 440"/>
    ${box(674, 400, 280, 80, "Parcel-label sender", "+216 •• ••• •02", "", 2, 620)}
    ${F.text(730, 358, "read on a", "tick", { "data-build": 2 })}
    ${F.text(730, 384, "parcel label", "tick", { "data-build": 2 })}
    <path data-build="2" data-build-delay="820" class="wire draw" pathLength="1" d="M312 318 C 262 318, 262 440, 300 440"/>
    ${box(20, 400, 280, 80, "Payment handle", "a mobile wallet", "", 2, 820)}
    ${F.text(238, 358, "on a payment", "tick", { "text-anchor": "end", "data-build": 2 })}
    ${F.text(238, 384, "receipt", "tick", { "text-anchor": "end", "data-build": 2 })}
    <path data-build="3" class="wire hint draw" pathLength="1" d="M430 340 C 430 440, 310 440, 310 540"/>
    <path data-build="3" class="wire hint draw" pathLength="1" d="M544 340 C 544 440, 664 440, 664 540"/>
    ${box(180, 540, 260, 76, "A similar name", "a hint, not proof", "ghost", 3)}
    ${box(534, 540, 260, 76, "The same photo", "a hint, not proof", "ghost", 3)}
    <g data-build="4">${F.rect(674, 400, 280, 80, "none", { rx: 12, stroke: "var(--red)", "stroke-width": 3 })}</g>`;

  Deck.slide({
    id: "graph",
    class: "s-graph",
    title: "The identity graph",
    part: "Inside the platform",
    time: 50,
    notes: `One store has many faces. In the demo, the TikTok store BestDeals changed its handle, used one number in the chat and another on the parcel label.

The identity graph links them when evidence ties them: the same account id after a rename, a number read in the evidence or on a parcel label, a wallet on a receipt. These proof links merge into one cluster.

A similar name or a shared photo only suggests a link, and a moderator confirms it, because unrelated stores share stock photos.

So a claim on the parcel number counts for the whole store, and a renamed page keeps its history. Vérifier gives the same answer for the old handle and the new one.`,
    html: String.raw`
      <header class="mast"><span><b class="n">10</b>The identity graph</span><span class="brand">TrustLink<b>TN</b></span></header>
      <h2 class="head">One store, many faces, <em>one record</em>.</h2>
      <div class="g fill">
        <div class="fig c7">
          <svg viewBox="0 0 974 620" role="img" aria-label="Identity graph of the demo store BestDeals: its TikTok page, its former handle, its chat number, the number on its parcel label and a payment handle are linked into one cluster by proof; a similar name and a shared photo only suggest links.">
            ${svg}
          </svg>
        </div>
        <ol class="facts tight c5">
          <li data-build="1"><span class="k">01</span><div><b>A renamed page keeps its history</b><p>Bound to its permanent account id, not its handle.</p></div></li>
          <li data-build="2"><span class="k">02</span><div><b>Proof links identifiers</b><p>A number in evidence, a parcel sender, a receipt wallet.</p></div></li>
          <li data-build="3"><span class="k">03</span><div><b>Hints only suggest</b><p>A similar name or shared photo waits for a moderator.</p></div></li>
          <li data-build="4"><span class="k">04</span><div><b>A claim counts for the cluster</b><p>A claim on the parcel number reaches the store.</p></div></li>
        </ol>
      </div>
      <p class="src"><span>Source: report, Chapter 2 · Global class diagram (Identifier, Cluster); Figure 3.19</span><span>Demo store, invented</span></p>
    `,
  });
})();
