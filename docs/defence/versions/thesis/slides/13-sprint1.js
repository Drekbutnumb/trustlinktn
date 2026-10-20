Deck.slide({
  id: "sprint1",
  title: "Sprint 1: accounts, identity, store verification",
  part: "6 · Contributions",
  time: 50,
  notes: `Section six, the contributions, sprint by sprint. Sprint one built the ground. An account exists only after an SMS code confirmed a Tunisian number; the first request answers the same way whether or not the number is registered, so nobody can probe which numbers exist. Passwords are hashed with Argon2id; refresh tokens rotate at every use and reusing an old one revokes the whole family; a staff member signs in with a password and then an SMS code, for twelve hours.

This is the answer to the third technical question. A Tunisian mobile number has eight digits, so a plain hash protects nothing: all the numbers can be enumerated. The number is normalized to E.164, then kept as an HMAC with a key that lives outside the database, for exact lookups, as an AES-256-GCM ciphertext with its key id, so keys rotate, and as a masked hint.

A store proves that it owns its page with a one-time code placed in the bio, read by a headless browser as a visitor; the code counts only where the owner alone writes. A store born on TrustLinkTN is verified by its confirmed number and e-mail, with the tag "Vérifiée sur TrustLinkTN", never the plain "Vérifiée".`,
  html: String.raw`
    <header class="head"><span class="sec"><b>§ 6</b>Contributions · Sprint 1</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>An account exists only behind a confirmed number; a store acts only after proving its page.</h2>
    <div class="cols-2 fill">
      <figure class="fig" data-build="1">
        <div class="img" style="border:0;background:none;padding:0">
          <svg class="diag" viewBox="0 0 900 560" role="img" aria-label="A phone number is normalized to E.164, then stored three ways: an HMAC with a key outside the database for lookups, an AES-256-GCM ciphertext with its key id, and a masked hint; a plain hash is refused because eight-digit numbers can be enumerated.">
            <rect class="box tint" x="4" y="40" width="280" height="88" rx="10"/>
            <text class="m" x="24" y="74">TYPED BY THE USER</text>
            <text class="t" x="24" y="110">+216 22 123 456</text>
            <path class="arrow" d="M144 128 V176 M132 164 L144 178 L156 164"/>
            <rect class="box" x="4" y="180" width="280" height="88" rx="10"/>
            <text class="m" x="24" y="214">E.164 · phonenumbers</text>
            <text class="t" x="24" y="250">+21622123456</text>
            <path class="arrow" d="M284 224 H336 M324 212 L338 224 L324 236"/>
            <path class="arrow" d="M310 224 V96 H336 M324 84 L338 96 L324 108"/>
            <path class="arrow" d="M310 224 V352 H336 M324 340 L338 352 L324 364"/>
            <rect class="box" x="342" y="52" width="554" height="88" rx="10"/>
            <text class="m" x="362" y="86">HMAC-SHA256 · key outside the database</text>
            <text class="t" x="362" y="122">9f2c41d0… → lookup, uniqueness</text>
            <rect class="box" x="342" y="180" width="554" height="88" rx="10"/>
            <text class="m" x="362" y="214">AES-256-GCM · key id with the row</text>
            <text class="t" x="362" y="250">k2:Qx81vTn0… → a code, staff, the store</text>
            <rect class="box" x="342" y="308" width="554" height="88" rx="10"/>
            <text class="m" x="362" y="342">MASKED HINT</text>
            <text class="t" x="362" y="378">+216 •• ••• 456 → the owner</text>
            <path class="dash" d="M4 440 H896"/>
            <text class="r" x="4" y="490">Never a plain hash:</text>
            <text class="s" x="4" y="528">8-digit numbers can all be enumerated, so a plain hash protects nothing.</text>
          </svg>
        </div>
        <figcaption><b>Fig. 6</b> · The three forms of a stored phone number; the e-mail address follows the same scheme. <span class="r">Report, §3.1, Fig. 3.5</span></figcaption>
      </figure>
      <dl class="kv" data-build="2">
        <div><dt>Sign-up</dt><dd>The SMS code comes first; the account, its phone identifier and its session are written in <b>one transaction</b>; the token is consumed last with an atomic GETDEL.</dd></div>
        <div><dt>Sessions</dt><dd>Argon2id passwords; JWT access token 15 min; refresh tokens <b>rotate</b>, reuse revokes the family; staff: password, then an SMS code, 12-hour sessions.</dd></div>
        <div><dt>Ownership</dt><dd>A code <b>TL-</b> plus six characters in the page's bio, read by headless Chromium as a visitor; a 90-day period; elsewhere on the page it only goes to a moderator.</dd></div>
        <div><dt>Born here</dt><dd>Confirmed number and e-mail → tag <b>“Vérifiée sur TrustLinkTN”</b>; name similarity to a verified store refused at 0.85; 5 open orders until 3 are received.</dd></div>
      </dl>
    </div>
    <footer class="foot"><span class="cite">[14] Argon2 RFC 9106 · [15] E.164 · [16] HMAC · [17] GCM · [63] RFC 9700 · [64] JWT · [47] Playwright</span><span class="ref">Report, §3.1, Fig. 3.2–3.5</span></footer>
  `,
});
