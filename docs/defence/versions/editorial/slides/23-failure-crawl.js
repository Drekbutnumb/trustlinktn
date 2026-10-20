(() => {
  const F = window.Fig;
  const unit = 974 / 111;
  const web = [["Guest", 11, "s4"], ["Buyer", 25, "s3"], ["Store", 37, "s2"], ["Moderator", 38, "s1"]];
  const app = [["Guest", 17, "s4"], ["Buyer", 33, "s3"], ["Store", 44, "s2"]];
  const bar = (items, y, build) => {
    let x = 0;
    return items.map((it, i) => {
      const w = it[1] * unit;
      const out = `
        <rect class="${it[2]} gx" data-build="${build}" data-build-delay="${300 + i * 160}" x="${F.r(x)}" y="${y}" width="${F.r(w - 4)}" height="44" rx="3"/>
        ${F.text(x + 2, y + 72, it[0], "tick", { "data-build": build })}
        ${F.text(x + 2, y + 100, String(it[1]), "val", { "data-build": build })}`;
      x += w;
      return out;
    }).join("");
  };
  const ways = [["503", ["every API call", "fails"]], ["Network", ["the connection", "drops"]], ["4 s", ["answers come", "late"]], ["429", ["with Retry-After"]]];
  const cells = ways.map((w, i) => `
    <g data-build="3" data-build-delay="${300 + i * 140}">
      ${F.line(i * 243.5, 396, i * 243.5 + 212, 396, "axis")}
      ${F.text(i * 243.5, 442, w[0], "disp")}
      ${w[1].map((s, k) => F.text(i * 243.5, 474 + k * 26, s, "tick")).join("")}
    </g>`).join("");
  const svg = `
    ${F.text(0, 24, "111 pages of the website, by role", "k")}
    ${F.text(974, 24, "111", "val", { "text-anchor": "end" })}
    ${bar(web, 40, 1)}
    ${F.text(0, 190, "94 screens of the phone app, by role", "k")}
    ${F.text(974, 190, "94", "val", { "text-anchor": "end" })}
    ${bar(app, 206, 2)}
    ${F.text(0, 366, "Each page is opened in four ways", "k")}
    ${cells}`;

  Deck.slide({
    id: "crawl",
    class: "s-crawl",
    title: "The failure crawl",
    part: "How it was built",
    time: 35,
    notes: `A screen with no data must still say what happened. Before this work, with the API down, the store page said the store did not exist and the Marché said there was nothing for these filters: a false fact instead of a failure. Now every screen uses one shared state that gives the cause and a button Réessayer.

Two failure crawls check it with Playwright: one hundred eleven pages of the website, eleven for a guest, twenty-five for a buyer, thirty-seven for a store, thirty-eight for a moderator, and ninety-four screens of the phone app. Each page is opened in four ways: every API call answers 503, the network fails, the answers come four seconds late, or 429 with Retry-After.

The crawl fails if an error page appears, if a spinner never stops, if Réessayer is missing where there is data to load, or if the screen does not come back once the API answers again. The nightly run uses all four ways: four hundred forty-four checks pass on the production build in eight minutes.`,
    html: String.raw`
      <header class="mast"><span><b class="n">23</b>Failure states</span><span class="brand">TrustLink<b>TN</b></span></header>
      <h2 class="head">Every page survives a dead, slow or <em>rate-limited</em> API.</h2>
      <div class="g fill">
        <div class="c5 hero">
          <span class="v" data-count="444">444</span>
          <span class="l">checks: 111 pages × 4 ways, every night on the production build</span>
          <span class="s" data-build="3">A check fails if an error page appears, a spinner never stops, Réessayer is missing where there is data to load, or the screen does not come back once the API answers again.</span>
          <span class="s" data-build="3">All pass in 8 minutes. The 94 app screens pass in the four ways as well.</span>
        </div>
        <div class="fig c7">
          <svg viewBox="0 0 974 510" role="img" aria-label="The failure crawl: 111 website pages (11 guest, 25 buyer, 37 store, 38 moderator) and 94 app screens (17 guest, 33 buyer, 44 store), each opened in four ways: 503, network failure, a 4-second delay and 429.">
            ${svg}
          </svg>
        </div>
      </div>
      <p class="src"><span>Source: report, Chapter 5 · Offline copy and failure states</span><span>Playwright · crawl-failures · shared LoadState / LoadFailure</span></p>
    `,
  });
})();
