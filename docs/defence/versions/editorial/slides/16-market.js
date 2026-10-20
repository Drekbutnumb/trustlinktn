Deck.slide({
  id: "market",
  class: "s-market",
  title: "Marché and messages",
  part: "Inside the platform",
  time: 40,
  notes: `The Marché was added on top of the proposal. Verified stores sell, buyers pay at delivery only, and the store ships with its own carrier. Sorting is neutral: newest, price, or followed stores, never paid.

Conversations exist only around a product or an order. Here a store answers a question about a denim jacket and asks to be paid first, thirty dinars through D17, a mobile payment app. The message is not blocked. The buyer reads a warning under it: on TrustLinkTN you pay the courier when the parcel is there. She decides.

Thirty-four pay-first phrases are detected, in French, English, Arabic and Derja, with Arabizi digits read as letters.`,
  html: String.raw`
    <header class="mast"><span><b class="n">16</b>Commerce</span><span class="brand">TrustLink<b>TN</b></span></header>
    <h2 class="head">A market where <em>no money</em> passes through.</h2>
    <div class="g fill">
      <div class="c5 stack sm">
        <ul class="chips" data-build="1"><li>Verified stores only</li><li>Paid at delivery</li><li>The store's own carrier</li><li>Neutral sorting</li></ul>
        <ol class="facts tight">
          <li data-build="1"><span class="k">01</span><div><b>Talk only about a product or an order</b><p>No free chat between strangers.</p></div></li>
          <li data-build="2"><span class="k">02</span><div><b>“Pay first” is detected</b><p>34 phrases in French, English, Arabic and Derja.</p></div></li>
          <li data-build="3"><span class="k">03</span><div><b>A warning, never a block</b><p>The buyer reads the rule: pay at delivery. She decides.</p></div></li>
        </ol>
      </div>
      <figure class="figure c7" data-build="1">
        <img src="../../../report/figures/screens/c5-messages.png" data-dark="../../../report/figures/screens/c5-messages-dark.png" alt="The Messages page: a question about a denim jacket, the store's answer asking for an advance of 30 DT by D17, and the warning under it that the store asks to be paid before delivery and that the message is not blocked.">
        <figcaption>Website · Messages · a question about a product · the warning under a pay-first message</figcaption>
      </figure>
    </div>
    <p class="src"><span>Source: report, Figure 5.10 · Messages, pay-first warning; Chapter 5 · pay_first_phrases</span><span>Demo store Mode Sfax</span></p>
  `,
});
