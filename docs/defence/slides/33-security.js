document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-q" id="q8" data-label="Security" data-part="5" data-time="0" data-appendix>
  <style>
    #q8 .qcards{gap:22px;margin-top:30px}
    #q8 .qcards .panel{height:318px;padding:22px 26px 20px;display:flex;flex-direction:column}
    #q8 .qcards .hd{display:flex;align-items:center;gap:16px}
    #q8 .qcards .hd .ico{width:52px;height:52px;border-radius:14px}
    #q8 .qcards .hd .ico svg{width:28px;height:28px}
    #q8 .qcards h3{font-size:30px;margin:0;line-height:1.15}
    #q8 .qcards .val{margin-top:14px;display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-family:var(--fm);font-weight:500;font-size:28px;line-height:1.2;letter-spacing:0;color:var(--text)}
    #q8 .qcards .val.red{color:var(--red-text)}
    #q8 .qcards .val small{font-family:var(--fm);font-size:22px;color:var(--faint)}
    #q8 .qcards p{font-size:24px;line-height:1.38;margin-top:10px}
    #q8 .viz{margin-top:auto;display:flex;align-items:center;gap:10px;flex-wrap:nowrap;padding-top:12px}
    #q8 .viz .ui-chip{font-size:22px;padding:3px 12px}
    #q8 .viz .ui-chip svg{stroke:var(--red-text)}
    #q8 .viz .ar{font-family:var(--fm);font-size:24px;color:var(--faint)}
    #q8 .pips{display:inline-flex;gap:6px;align-items:center}
    #q8 .pips i{width:16px;height:16px;border-radius:50%;border:2px solid var(--red);background:var(--red)}
    #q8 .pips svg{width:24px;height:24px;margin-left:6px;fill:none;stroke:var(--red-text);stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
  </style>
  <p class="eyebrow mono sr"><span class="idx">Q8</span>Appendix · Security</p>
  <h2 class="sr" data-vt="q8">Security?</h2>
  <div class="qcards">
    <article class="panel b" data-step="1"><div class="hd"><span class="ico"><svg><use href="#i-key"/></svg></span><h3>Passwords</h3></div><div class="val">Argon2id<small>5 / 15 min</small></div><p>Argon2id. Five failures in 15 minutes lock the identifier for 5 minutes.</p><div class="viz"><span class="pips" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span class="ar">→</span><span class="ui-chip"><svg><use href="#i-lock"/></svg>5 min</span></div></article>
    <article class="panel b" data-step="2"><div class="hd"><span class="ico"><svg><use href="#i-lock"/></svg></span><h3>Numbers and e-mails</h3></div><div class="val">HMAC-SHA256 + AES-256-GCM</div><p>HMAC-SHA256 plus AES-256-GCM with a key id, so keys rotate.</p><div class="viz"><span class="ui-chip mono">hmac 9f2c…</span><span class="ui-chip mono">aes k2:Qx…</span></div></article>
    <article class="panel b" data-step="3"><div class="hd"><span class="ico"><svg><use href="#i-clock"/></svg></span><h3>Sessions</h3></div><div class="val">15 min</div><p>Access token 15 minutes. Refresh tokens rotate; reusing one revokes the family.</p><div class="viz"><span class="ui-chip mono">access</span><span class="ar">→</span><span class="ui-chip mono"><svg><use href="#i-key"/></svg>refresh</span></div></article>
    <article class="panel b" data-step="4"><div class="hd"><span class="ico"><svg><use href="#i-phone"/></svg></span><h3>SMS codes</h3></div><div class="val">5 attempts<small>5 min</small></div><p>Stored as an HMAC, 5 attempts, 5 minutes. The first request never reveals who is registered.</p><div class="viz"><span class="pips" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i></span><span class="ar">→</span><span class="ui-chip"><svg><use href="#i-clock"/></svg>5 min</span></div></article>
    <article class="panel b" data-step="5"><div class="hd"><span class="ico"><svg><use href="#i-server"/></svg></span><h3>Rate limits</h3></div><div class="val">Redis</div><p>On lookups, codes and sign-in, in Redis, with the waiting time returned.</p><div class="viz"><span class="ui-chip">lookups</span><span class="ui-chip">codes</span><span class="ui-chip">sign-in</span></div></article>
    <article class="panel b" data-step="6"><div class="hd"><span class="ico"><svg><use href="#i-eye"/></svg></span><h3>Staff access</h3></div><div class="val">12 h</div><p>Password, then an SMS code; 12-hour sessions. An original outside their cases needs a reason. All logged.</p><div class="viz"><span class="ui-chip">password</span><span class="ar">→</span><span class="ui-chip"><svg><use href="#i-phone"/></svg>SMS code</span></div></article>
  </div>
  <button type="button" class="backlink mono" data-go="qa"><svg class="li"><use href="#i-back"/></svg>All questions</button>
  <aside class="notes">Passwords are hashed with Argon2id, and five failed sign-ins in fifteen minutes lock the identifier for five minutes. Phone numbers and e-mails are stored as an HMAC and an AES-256-GCM ciphertext with its key id, so keys can rotate. The access token lives fifteen minutes; refresh tokens rotate at each use, and reusing an old one revokes the whole family. SMS codes are stored as an HMAC with five attempts and a five-minute expiry. Rate limits protect lookups and codes. Staff sign in with a password and then an SMS code, and a staff session lasts twelve hours. Opening an original outside one's own cases needs a reason from a list, every opening is logged with its reason, and a nightly watcher compares what each staff member opened with the cases they handled. A watermark on each buyer report traces a leaked screenshot.</aside>
</section>
`);
