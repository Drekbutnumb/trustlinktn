Deck.slide({
  id: "security",
  class: "s-sec",
  title: "Security",
  part: "Guarantees",
  time: 80,
  notes: `Security, as specified. A phone number is normalized to E.164, then stored three ways: an HMAC-SHA256 for exact lookups and uniqueness, with a secret key that lives outside the database and a key version on each row; an AES-256-GCM ciphertext, with its key id, used to send a code or to show the number to staff or to the store of an order, both logged; and a masked hint. A plain hash would protect nothing: Tunisian mobile numbers have eight digits, so all of them can be enumerated. E-mails follow the same scheme.

Passwords are hashed with Argon2id, and five failed sign-ins in fifteen minutes lock the identifier for five minutes. The access token is a JWT valid fifteen minutes; refresh tokens rotate at every use, and reusing an old one revokes its whole family. SMS codes are stored as an HMAC, with five attempts and a five-minute expiry, and the first request never reveals who is registered.

Staff sign in with a password and then an SMS code; a staff session lasts twelve hours. Opening an original outside one's own cases needs a reason, every opening is logged, and a nightly watcher compares what each staff member opened with the cases they handled. Rate limits live in Redis. With APP_ENV set to prod, the API refuses to start on demo settings, naming each problem.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">14</span>Security</p>
    <h2>Matched, never readable. Audited, never silent.</h2>
    <figure class="bp" data-build="1">
      <svg viewBox="0 0 1696 176" width="1696" height="176" role="img" aria-label="A phone number is normalized to E.164 and stored as an HMAC-SHA256 for lookups, an AES-256-GCM ciphertext with its key id, and a masked hint.">
        <defs><marker id="sc-ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path class="ah" d="M0 0L10 5L0 10z"/></marker></defs>
        <g data-build="1"><text class="lab" x="0" y="30">8-digit numbers can all be enumerated:</text><text class="lab" x="0" y="54">a plain hash protects nothing</text><rect class="box" x="0" y="64" width="250" height="48"/><text class="fg" x="125" y="95" text-anchor="middle">+216 22 123 456</text><path class="wire draw" pathLength="1" d="M250 88 H306" marker-end="url(#sc-ah)"/><rect class="box" x="310" y="64" width="300" height="48"/><text class="fg" x="460" y="95" text-anchor="middle">E.164 · +21622123456</text></g>
        <g data-build="2"><path class="wire draw" pathLength="1" d="M610 88 H660"/><rect class="box red" x="662" y="22" width="26" height="132" rx="13"/><path class="wire draw" pathLength="1" d="M688 88 C730 88 730 30 776 30" marker-end="url(#sc-ah)"/><path class="wire draw" pathLength="1" d="M688 88 H776" marker-end="url(#sc-ah)"/><path class="wire draw" pathLength="1" d="M688 88 C730 88 730 146 776 146" marker-end="url(#sc-ah)"/></g>
        <g data-build="3">
          <rect class="box" x="780" y="8" width="220" height="44"/><text class="fg" x="890" y="37" text-anchor="middle">HMAC-SHA256</text><text class="s" x="1020" y="37">lookups · key outside the DB · key version per row</text>
          <rect class="box" x="780" y="66" width="220" height="44"/><text class="fg" x="890" y="95" text-anchor="middle">AES-256-GCM</text><text class="s" x="1020" y="95">codes · staff or the order's store, logged · key id kept</text>
          <rect class="box" x="780" y="124" width="220" height="44"/><text class="fg" x="890" y="153" text-anchor="middle">hint •• ••• 456</text><text class="s" x="1020" y="153">the only form a screen shows</text>
        </g>
      </svg>
    </figure>
    <div class="cards fill">
      <article class="card" data-build="4"><h4>Passwords and sign-in</h4><p>Argon2id. Five failures in 15 minutes lock the identifier for 5 minutes. Sign-in by password or by an SMS code; a code never creates an account.</p></article>
      <article class="card" data-build="4"><h4>Sessions</h4><p>A JWT access token valid 15 minutes. Refresh tokens rotate at every use; reusing an old one revokes its whole family.</p></article>
      <article class="card" data-build="4"><h4>SMS codes</h4><p>Stored as an HMAC, 5 attempts, 5 minutes. The first request never reveals who is registered. Rate limits on codes, lookups and sign-in live in Redis, with the waiting time returned.</p></article>
      <article class="card" data-build="5"><h4>Staff</h4><p>Password, then an SMS code; 12-hour sessions. An original outside one's own cases needs a reason from a list; every opening is logged; a nightly watcher compares openings with cases handled.</p></article>
      <article class="card" data-build="5"><h4>Files and leaks</h4><p>Presigned PUT valid 15 minutes, a frozen key, magic bytes and a server-side SHA-256. Masked copies carry no metadata. Buyer reports are watermarked, so a leaked screenshot can be traced.</p></article>
      <article class="card" data-build="5"><h4>Production guard</h4><p>With <span class="mono">APP_ENV=prod</span> the API refuses to start on demo settings and names each problem (12 tests). Every response carries a request id; log lines hold no personal data.</p></article>
    </div>
  `,
});
