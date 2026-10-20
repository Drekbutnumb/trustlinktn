Deck.slide({
  id: "q8",
  title: "Q8 · Security",
  part: "Appendix",
  time: 0,
  notes: `Passwords are hashed with Argon2id, and five failed sign-ins in fifteen minutes lock the identifier for five minutes. Phone numbers and e-mails are stored as an HMAC and an AES-256-GCM ciphertext with its key id, so keys can rotate. The access token lives fifteen minutes; refresh tokens rotate at each use, and reusing an old one revokes the whole family. SMS codes are kept as an HMAC with five attempts and a five-minute expiry, and the first request never reveals who is registered. Rate limits protect lookups, codes and sign-in. Staff sign in with a password and then an SMS code, for twelve hours; opening an original outside one's own cases needs a reason from a list, every opening is logged, a nightly watcher compares what each staff member opened with the cases they handled, and a watermark on each buyer report traces a leaked screenshot.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>Q8</b>Appendix · Security</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>Security: hashed secrets, rotating sessions, rate limits, and staff who are watched too.</h2>
    <div class="cols-3 fill" style="grid-template-rows:1fr 1fr" data-build="1">
      <article class="card"><p class="lab">Passwords</p><h3>Argon2id</h3><p>Five failures in 15 minutes lock the identifier for 5 minutes; a wrong identifier and a wrong password give the same message.</p></article>
      <article class="card"><p class="lab">Numbers and e-mails</p><h3>HMAC-SHA256 + AES-256-GCM</h3><p>A key id with each row, so keys rotate; the HMAC key lives outside the database.</p></article>
      <article class="card"><p class="lab">Sessions</p><h3>15-minute access token</h3><p>Refresh tokens rotate at every use; reusing an old one revokes the whole family (RFC 9700).</p></article>
      <article class="card"><p class="lab">SMS codes</p><h3>An HMAC, 5 attempts, 5 minutes</h3><p>The first request never reveals who is registered; only the newest code of a purpose is valid.</p></article>
      <article class="card"><p class="lab">Rate limits</p><h3>Lookups, codes, sign-in</h3><p>In Redis, with the waiting time returned (429 with Retry-After); the client-address fix is deferred.</p></article>
      <article class="card"><p class="lab">Staff access</p><h3>Password, then an SMS code</h3><p>12-hour sessions; a reason to open an original outside one's cases, every opening logged, a nightly review; watermarked buyer reports.</p></article>
    </div>
    <footer class="foot"><span class="cite">[14] Argon2 · [16] HMAC · [17] GCM · [63] RFC 9700 · [64] JWT · Report, §3.1, Table 2.1</span><span class="back" data-go="qa">All questions</span></footer>
  `,
});
