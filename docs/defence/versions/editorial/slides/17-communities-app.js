Deck.slide({
  id: "app",
  class: "s-app",
  title: "Communities and the app",
  part: "Inside the platform",
  time: 40,
  notes: `Communities let members ask before buying, but they never accuse people. Here a member writes a Derja label word about a page. The post is refused, the word is highlighted, and the box offers to file a claim with this text instead, with evidence and a right of reply. Phone numbers are blocked the same way.

On the right is the Android app, built with Expo on the same API and the same rules: the Marché with the total to hand to the courier, and the orders in Arabic, laid out from right to left while references and amounts keep their reading order. Three languages on both clients; screens with private data block screenshots.`,
  html: String.raw`
    <header class="mast"><span><b class="n">17</b>Communities and the phone app</span><span class="brand">TrustLink<b>TN</b></span></header>
    <h2 class="head">Talk about facts, on the web <em>and on the phone</em>.</h2>
    <div class="g fill">
      <div class="c6 rows top">
        <figure class="figure contain" data-build="1">
          <img src="../../../report/figures/screens/c5-composer.png" data-dark="../../../report/figures/screens/c5-composer-dark.png" alt="The community writing box refusing a post that puts a Derja label word on a page: the word is highlighted and the box offers to file a claim with this text instead.">
          <figcaption>Communautés · a post refused for a label word · “déposez une réclamation avec ce texte”</figcaption>
        </figure>
        <p class="note" data-build="1" style="margin-top:14px">A label word or a phone number is refused, <b>with “file a claim” instead</b>. Communities never name or accuse people.</p>
      </div>
      <div class="c6 phones">
        <figure data-build="2">
          <div class="phone"><img src="../../../report/figures/screens/c5-app-market.png" data-dark="../../../report/figures/screens/c5-app-market-dark.png" alt="The Marché in the Android app: products with their price and the total to give the courier, the basket and the five tabs."></div>
          <figcaption>Marché · the total for the courier</figcaption>
        </figure>
        <figure data-build="3">
          <div class="phone"><img src="../../../report/figures/screens/c5-app-ar-orders.png" data-dark="../../../report/figures/screens/c5-app-ar-orders-dark.png" alt="The orders page of the Android app in Arabic, laid out from right to left, with order references and amounts kept left to right."></div>
          <figcaption>Arabic · right to left</figcaption>
        </figure>
      </div>
    </div>
    <p class="src"><span>Source: report, Figure 5.15 · A post refused for a label word; Figure 5.18 · The phone app</span><span>Android app · Expo SDK 57 · same API, same rules · FR, AR, EN</span></p>
  `,
});
