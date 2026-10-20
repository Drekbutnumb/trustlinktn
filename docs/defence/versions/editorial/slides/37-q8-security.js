Deck.slide({
  id: "q8",
  class: "s-q",
  title: "Q8 · Security",
  part: "Appendix",
  time: 0,
  notes: `Passwords are hashed with Argon2id, and five failed sign-ins in fifteen minutes lock the identifier for five minutes. Phone numbers and e-mails are stored as an HMAC and an AES-256-GCM ciphertext with its key id, so keys can rotate. The access token lives fifteen minutes; refresh tokens rotate at each use, and reusing an old one revokes the whole family. SMS codes are stored as an HMAC with five attempts and a five-minute expiry. Rate limits protect lookups and codes.

Staff sign in with a password and then an SMS code, and a staff session lasts twelve hours. Opening an original outside one's own cases needs a reason from a list, every opening is logged with its reason, and a nightly watcher compares what each staff member opened with the cases they handled. A watermark on each buyer report traces a leaked screenshot. One known item is deferred: the client IP behind the website server, which matters for a real launch, not the local demo.`,
  html: String.raw`
    <header class="mast"><span><b class="n">Q8</b>Appendix · Security</span><span class="brand">TrustLink<b>TN</b></span></header>
    <h2 class="head"><em>Security</em>?</h2>
    <button type="button" class="back" data-go="qa">All questions</button>
    <div class="qcards fill" style="grid-template-rows:1fr 1fr">
      <article data-build="1"><h3>Passwords</h3><p>Argon2id. Five failures in 15 minutes lock the identifier for 5 minutes.</p></article>
      <article data-build="1"><h3>Numbers and e-mails</h3><p>HMAC-SHA256 plus AES-256-GCM with a key id, so keys rotate.</p></article>
      <article data-build="1"><h3>Sessions</h3><p>Access token 15 minutes. Refresh tokens rotate; reusing one revokes the family.</p></article>
      <article data-build="2"><h3>SMS codes</h3><p>Stored as an HMAC, 5 attempts, 5 minutes. The first request never reveals who is registered.</p></article>
      <article data-build="2"><h3>Rate limits</h3><p>On lookups, codes and sign-in, in Redis, with the waiting time returned.</p></article>
      <article data-build="2"><h3>Staff access</h3><p>Password, then an SMS code; 12-hour sessions. An original outside their cases needs a reason. All logged, reviewed nightly.</p></article>
    </div>
    <p class="src"><span>Source: report, Table 2.1 · Security and privacy; Chapter 3 · Staff access</span><span>Deferred: the client IP behind the website server (docs/improvements.md, item 5)</span></p>
  `,
});
