Deck.slide({
  id: "privacy",
  class: "s-privacy",
  title: "Privacy by design",
  part: "Inside the platform",
  time: 50,
  notes: `Privacy is built into the data. A phone number is normalized to E.164, then stored as an HMAC-SHA256 digest for exact matching, with a secret key outside the database, and as an AES-256-GCM ciphertext that keeps its key id, so keys can rotate. A plain hash would protect nothing, because eight-digit numbers can be enumerated. The public, where allowed, sees only a hint.

For evidence, the table says who opens what. Originals are seen only by the uploader, by the reported party once a moderator approved the claim, and by staff, each opening logged with its reason. Everyone else sees, in a public dispute, only the masked copy that a moderator checked; in a private claim, nothing at all. A guarantee test files a claim and checks this table, down to the 404.

The legal frame is Organic Law 2004-63 on the protection of personal data.`,
  html: String.raw`
    <header class="mast"><span><b class="n">15</b>Privacy by design</span><span class="brand">TrustLink<b>TN</b></span></header>
    <h2 class="head">Every piece of personal data has <em>a clear reader</em>.</h2>
    <div class="g fill">
      <div class="c5 pipe">
        <p class="cap" data-build="1">A phone number</p>
        <p class="in" data-build="1">+216 22 123 456</p>
        <div class="row" data-build="1"><span class="k">E.164</span><span class="v">+21622123456</span><span class="t">normalized</span></div>
        <div class="row" data-build="2"><span class="k">HMAC</span><span class="v">SHA-256 · 9f2c41d0…</span><span class="t">exact lookup</span></div>
        <div class="row" data-build="2"><span class="k">AES</span><span class="v">256-GCM · k2:Qx81vTn0…</span><span class="t">key rotation</span></div>
        <div class="row" data-build="2"><span class="k">Hint</span><span class="v">•• ••• 456</span><span class="t">masked</span></div>
        <p class="note sm" data-build="2" style="margin-top:22px">The HMAC key lives outside the database. A plain hash would protect nothing: 8-digit numbers can be enumerated.</p>
      </div>
      <div class="c7" data-build="3">
        <table class="tbl sm">
          <thead><tr><th>Who opens an evidence file</th><th>Original</th><th>Masked copy</th></tr></thead>
          <tbody>
            <tr><th>The uploader</th><td>Always</td><td>Yes</td></tr>
            <tr><th>The reported party</th><td>Once a moderator approved the claim</td><td>Yes</td></tr>
            <tr><th>Moderators and administrators</th><td>Always; a reason outside their cases; each opening audited</td><td>Yes</td></tr>
            <tr><th>Anyone else, public dispute</th><td class="red">Never</td><td>Only the copy a moderator checked, images only</td></tr>
            <tr><th>Anyone else, private claim</th><td class="red">Never</td><td class="red">Never</td></tr>
          </tbody>
        </table>
        <p class="note sm" style="margin-top:20px">A buyer's phone is shown only to the store of her order, with her consent; each display is logged and shown to her.</p>
      </div>
    </div>
    <p class="src"><span>Source: report, Table 3.7 · Who can open an evidence file; Table 2.1 · Security and privacy</span><span>Legal frame: Organic Law No. 2004-63</span></p>
  `,
});
