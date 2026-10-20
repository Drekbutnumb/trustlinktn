document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-q" id="q8" data-label="Security" data-part="5" data-time="0" data-appendix>
  <p class="eyebrow mono sr"><span class="idx">Q8</span>Appendix · Security</p>
  <h2 class="sr" data-vt="q8">Security?</h2>
  <div class="qcards sr">
    <article class="panel"><span class="ico"><svg><use href="#i-key"/></svg></span><h3>Passwords</h3><p>Argon2id. Five failures in 15 minutes lock the identifier for 5 minutes.</p></article>
    <article class="panel"><span class="ico"><svg><use href="#i-lock"/></svg></span><h3>Numbers and e-mails</h3><p>HMAC-SHA256 plus AES-256-GCM with a key id, so keys rotate.</p></article>
    <article class="panel"><span class="ico"><svg><use href="#i-clock"/></svg></span><h3>Sessions</h3><p>Access token 15 minutes. Refresh tokens rotate; reusing one revokes the family.</p></article>
    <article class="panel"><span class="ico"><svg><use href="#i-phone"/></svg></span><h3>SMS codes</h3><p>Stored as an HMAC, 5 attempts, 5 minutes. The first request never reveals who is registered.</p></article>
    <article class="panel"><span class="ico"><svg><use href="#i-server"/></svg></span><h3>Rate limits</h3><p>On lookups, codes and sign-in, in Redis, with the waiting time returned.</p></article>
    <article class="panel"><span class="ico"><svg><use href="#i-eye"/></svg></span><h3>Staff access</h3><p>Password, then an SMS code; 12-hour sessions. An original outside their cases needs a reason. All logged.</p></article>
  </div>
  <button type="button" class="backlink mono" data-go="qa"><svg class="li"><use href="#i-back"/></svg>All questions</button>
  <aside class="notes">Passwords are hashed with Argon2id, and five failed sign-ins in fifteen minutes lock the identifier for five minutes. Phone numbers and e-mails are stored as an HMAC and an AES-256-GCM ciphertext with its key id, so keys can rotate. The access token lives fifteen minutes; refresh tokens rotate at each use, and reusing an old one revokes the whole family. SMS codes are stored as an HMAC with five attempts and a five-minute expiry. Rate limits protect lookups and codes. Staff sign in with a password and then an SMS code, and a staff session lasts twelve hours. Opening an original outside one's own cases needs a reason from a list, every opening is logged with its reason, and a nightly watcher compares what each staff member opened with the cases they handled. A watermark on each buyer report traces a leaked screenshot.</aside>
</section>
`);
