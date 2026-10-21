document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-life" data-label="The life of a claim" data-part="1" data-time="60">
  <style>
    .s-life .who{font-size:24px}
    .s-life .who .mono{font-size:22px}
    .s-life .node.ui{font-size:26px;line-height:1.3}
    .s-life .node header{margin-bottom:10px}
    .s-life .node .ico{width:44px;height:44px}
    .s-life .n01 .ui-chip{align-self:flex-start;margin-top:12px}
    .s-life .n01 .ui-proof{width:100%;height:96px;margin-top:14px}
    .s-life .n01 .ui-proof .pn{left:12px;top:12px}
    .s-life .ui-proof svg.ph{position:absolute;left:50%;top:50%;width:44px;height:44px;margin:-22px 0 0 -22px;fill:none;stroke:var(--ui-faint);stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
    .s-life .n02 h3{margin-bottom:12px}
    .s-life .n02 .chk{display:flex;flex-wrap:wrap;gap:8px}
    .s-life .n02 .ui-chip{padding:3px 14px;font-size:24px}
    .s-life .n02 .ui-chip.wide{white-space:normal;border-radius:20px;line-height:1.2;padding:4px 14px}
    .s-life .tk{flex:none;width:22px;height:22px;stroke-width:3;opacity:0;transform:scale(.4)}
    .s-life .node.on .tk{opacity:1;transform:none;transition:opacity .3s calc(800ms + var(--j) * 300ms),transform .45s var(--ease) calc(800ms + var(--j) * 300ms)}
    .s-life .node.fork{display:flex;flex-direction:column;gap:5px;padding:11px 22px 10px}
    .s-life .fork .lab{display:flex;align-items:center;gap:0}
    .s-life .fork .frow{display:flex;align-items:center;gap:12px}
    .s-life .fork .ui-state{font-size:26px;padding:4px 16px}
    .s-life .fork .ui-chip{font-size:22px}
    .s-life .fork .sub{margin-top:0;line-height:1.25}
    .s-life .n04 .lab{margin-top:2px}
    .s-life .n04 .ui-check{margin-top:10px}
    .s-life .n04 .ui-check-l{font-size:24px;line-height:1.25}
    .s-life .n04 .ui-state{align-self:flex-start;margin-top:16px;font-size:26px}
    .s-life .n04 .ui-chip{align-self:flex-start;margin-top:12px;font-size:24px}
    .s-life .tkn{position:absolute;left:0;top:0;width:48px;height:48px;z-index:7;pointer-events:none;opacity:0;offset-path:path("M380 530H430");offset-anchor:50% 50%;offset-distance:0%;transition:opacity .25s,scale .3s var(--ease);scale:.6}
    .s-life .tkn.show{opacity:1;scale:1}
    .s-life .tkn .tc{position:absolute;inset:0;display:grid;place-items:center;border-radius:12px;background:var(--ui-panel);border:2px solid var(--red);box-shadow:0 0 0 5px var(--red-soft),0 8px 22px rgba(0,0,0,.35)}
    .s-life .tkn .tc svg{width:28px;height:28px;fill:none;stroke:var(--ui-text);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    .s-life .tkn .tb{position:absolute;right:-12px;top:-12px;width:28px;height:28px;display:grid;place-items:center;border-radius:50%;background:var(--red);transition:transform .25s var(--ease)}
    .s-life .tkn .tb svg{width:17px;height:17px;fill:none;stroke:#fff;stroke-width:2.2;stroke-linecap:round;stroke-linejoin:round}
    .s-life .tkn .tb.pop{transform:scale(1.35)}
    @media (prefers-reduced-motion:reduce){.s-life .tkn{display:none}.s-life .node.on .tk{transition:none}}
  </style>
  <p class="eyebrow mono sr"><span class="idx">08</span>The life of a claim</p>
  <h2 class="sr">From a photo to a fact.</h2>
  <div class="who who-priv b" data-step="1"><svg class="li"><use href="#i-lock"/></svg><span class="mono">Private</span>The reporter and staff</div>
  <div class="who who-pub b" data-step="3"><svg class="li"><use href="#i-eye"/></svg><span class="mono">Public</span>Masked copies; originals stay private</div>
  <svg class="wires" viewBox="0 0 1920 1080" aria-hidden="true">
    <g class="ghost">
      <path d="M380 530H430"/><path d="M740 530C770 530 770 448 800 448"/><path d="M740 530C770 530 770 611 800 611"/><path d="M1230 448C1265 448 1265 530 1300 530"/><path d="M1230 611C1265 611 1265 530 1300 530"/>
      <path class="wbase" d="M120 748H1800"/>
    </g>
    <g class="wire" data-step="2"><path class="lit" pathLength="1" d="M380 530H430"/><path class="red" pathLength="1" d="M380 530H430"/><path class="head" pathLength="1" d="M380 530H430"/></g>
    <g class="wire" data-step="3"><path class="lit" pathLength="1" d="M740 530C770 530 770 448 800 448"/><path class="red" pathLength="1" d="M740 530C770 530 770 448 800 448"/><path class="head" pathLength="1" d="M740 530C770 530 770 448 800 448"/></g>
    <g class="wire" data-step="4"><path class="lit" pathLength="1" d="M740 530C770 530 770 611 800 611"/><path class="red" pathLength="1" d="M740 530C770 530 770 611 800 611"/><path class="head" pathLength="1" d="M740 530C770 530 770 611 800 611"/></g>
    <g class="wire" data-step="5"><path class="lit" pathLength="1" d="M1230 448C1265 448 1265 530 1300 530"/><path class="red" pathLength="1" d="M1230 448C1265 448 1265 530 1300 530"/><path class="head" pathLength="1" d="M1230 448C1265 448 1265 530 1300 530"/></g>
    <g class="wire" data-step="5"><path class="lit" pathLength="1" d="M1230 611C1265 611 1265 530 1300 530"/><path class="red" pathLength="1" d="M1230 611C1265 611 1265 530 1300 530"/><path class="head" pathLength="1" d="M1230 611C1265 611 1265 530 1300 530"/></g>
    <g class="wt" data-step="3"><path class="w0" pathLength="1" d="M800 748H1230"/><text class="wl" x="812" y="734">weight 0</text></g>
    <g class="wt" data-step="5"><path class="w1" pathLength="1" d="M1230 748C1270 748 1275 714 1315 714H1800"/><path class="w1a" d="M1230 748C1270 748 1275 714 1315 714H1800V748Z"/><text class="wl hot" x="1788" y="739" text-anchor="end">counts in the score</text></g>
    <g class="ports">
      <circle class="port" data-step="2" cx="380" cy="530" r="5"/><circle class="port" data-step="2" cx="430" cy="530" r="5"/>
      <circle class="port" data-step="3" cx="740" cy="530" r="5"/><circle class="port" data-step="3" cx="800" cy="448" r="5"/>
      <circle class="port" data-step="4" cx="800" cy="611" r="5"/>
      <circle class="port" data-step="5" cx="1230" cy="448" r="5"/><circle class="port" data-step="5" cx="1230" cy="611" r="5"/><circle class="port" data-step="5" cx="1300" cy="530" r="5"/>
    </g>
  </svg>
  <p class="wlab mono sr">Weight in the score</p>
  <div class="ghostcard" style="--x:120px;--y:372px;--w:260px;--h:316px"></div>
  <div class="ghostcard" style="--x:430px;--y:372px;--w:310px;--h:316px"></div>
  <div class="ghostcard" style="--x:800px;--y:372px;--w:430px;--h:153px"></div>
  <div class="ghostcard" style="--x:800px;--y:535px;--w:430px;--h:153px"></div>
  <div class="ghostcard" style="--x:1300px;--y:372px;--w:500px;--h:316px"></div>
  <div class="ghostcard" style="--x:800px;--y:790px;--w:1000px;--h:150px"></div>
  <article class="node n01 ui panel b" data-step="1" style="--x:120px;--y:372px;--w:260px;--h:316px">
    <i class="scan" aria-hidden="true"></i>
    <header><span class="ico"><svg><use href="#i-photo"/></svg></span><span class="mono n">01</span></header>
    <h3 class="rv" style="--i:0">Claim filed</h3>
    <span class="ui-chip rv" style="--i:1"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-lock"/></svg>private</span>
    <div class="ui-proof rv" style="--i:2"><span class="pn">P1</span><svg class="ph" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-photo"/></svg></div>
  </article>
  <article class="node n02 ui panel b" data-step="2" style="--x:430px;--y:372px;--w:310px;--h:316px">
    <i class="scan" aria-hidden="true"></i>
    <header><span class="ico"><svg><use href="#i-scan"/></svg></span><span class="mono n">02</span></header>
    <h3 class="rv" style="--i:0">Proof checks</h3>
    <div class="chk">
      <span class="ui-chip rv" style="--i:1">cible<svg class="tk" style="--j:0" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-check"/></svg></span>
      <span class="ui-chip rv" style="--i:2">date<svg class="tk" style="--j:1" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-check"/></svg></span>
      <span class="ui-chip rv" style="--i:3">montant<svg class="tk" style="--j:2" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-check"/></svg></span>
      <span class="ui-chip wide rv" style="--i:4">fichier jamais réutilisé<svg class="tk" style="--j:3" viewBox="0 0 24 24" aria-hidden="true"><use href="#i-check"/></svg></span>
    </div>
  </article>
  <article class="node fork ui panel b" data-step="3" style="--x:800px;--y:372px;--w:430px;--h:153px">
    <i class="scan" aria-hidden="true"></i>
    <p class="mono lab rv" style="--i:0"><span class="n">03a</span>Public state</p>
    <div class="frow rv" style="--i:1"><span class="ui-state" data-state="unverified"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-clock"/></svg>Non vérifié</span><span class="ui-chip mono">weight 0</span></div>
    <p class="sub rv" style="--i:2">The required checks passed.</p>
  </article>
  <article class="node fork ui panel b" data-step="4" style="--x:800px;--y:535px;--w:430px;--h:153px">
    <i class="scan" aria-hidden="true"></i>
    <p class="mono lab rv" style="--i:0"><span class="n">03b</span>AI fast-track</p>
    <div class="frow rv" style="--i:1"><span class="ui-state" data-state="final"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-spark"/></svg>Revue finale</span><span class="ui-chip mono">weight 0</span></div>
    <p class="sub rv" style="--i:2">Never after Non vérifié.</p>
  </article>
  <article class="node n04 final ui panel b" data-step="5" style="--x:1300px;--y:372px;--w:500px;--h:316px">
    <i class="scan" aria-hidden="true"></i>
    <header><span class="ico"><svg><use href="#i-shield"/></svg></span><span class="mono n">04</span></header>
    <p class="mono lab rv" style="--i:0">A moderator confirms</p>
    <div class="ui-check on rv" style="--i:1"><span class="box"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-check"/></svg></span><div><div class="ui-check-l">La cible signalée apparaît dans les preuves</div></div></div>
    <span class="ui-state hot rv" data-state="verified" style="--i:2"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-shield"/></svg>Vérifié par un modérateur</span>
    <span class="ui-chip hot rv" style="--i:3">counts in the score</span>
  </article>
  <div class="lane-label b" data-step="6">
    <p class="mono lab"><span class="n">05</span>Right of reply</p>
    <p class="txt">Publication opens the thread. Entries are never edited or deleted.</p>
  </div>
  <div class="lane panel b" data-step="6" style="--x:800px;--y:790px;--w:1000px;--h:150px">
    <i class="scan" aria-hidden="true"></i>
    <div class="seg rv" style="--i:1"><span class="ico"><svg><use href="#i-reply"/></svg></span><p class="mono lab">The store</p><h4>Answers with proof</h4><p class="sub">3 turns, 10 days each</p></div>
    <div class="seg rv" style="--i:3"><span class="ico"><svg><use href="#i-doc"/></svg></span><p class="mono lab">Outcome</p><h4>A fact, not a verdict</h4><p class="sub">“resolved: refunded”</p></div>
    <div class="seg rv" style="--i:5"><span class="ico"><svg><use href="#i-appeal"/></svg></span><p class="mono lab">Appeal</p><h4>Another moderator</h4><p class="sub">once, within 7 days</p></div>
  </div>
  <div class="tkn ui" data-k="a" aria-hidden="true"><span class="tc"><svg viewBox="0 0 24 24"><use href="#i-doc"/></svg></span><span class="tb"><svg viewBox="0 0 24 24"><use href="#i-lock"/></svg></span></div>
  <div class="tkn ui" data-k="b" aria-hidden="true"><span class="tc"><svg viewBox="0 0 24 24"><use href="#i-doc"/></svg></span><span class="tb"><svg viewBox="0 0 24 24"><use href="#i-scan"/></svg></span></div>
  <aside class="notes">This is the life of a claim, and it branches, like the code. A claim is filed privately, with at least one photo. Automatic proof checks run. If they pass, the dispute goes public as Non vérifié, with weight zero. If stricter conditions also hold, the AI fast-track publishes it as Revue finale, also with weight zero. A Non vérifié dispute never moves to Revue finale. Both branches meet at the moderator, who must confirm that the store appears in the evidence. Only then does it become Vérifié par un modérateur and count in the score. From publication, the store answers with proof, turn by turn. The outcome is a fact, and either side can appeal once.</aside>
</section>
`);
(() => {
  const slide = document.currentScript.previousElementSibling;
  const [A, B] = [...slide.querySelectorAll(".tkn")];
  const glyph = (t, id) => { t.querySelector(".tb use").setAttribute("href", `#${id}`); };
  const SEG = {
    ab: "M380 530H430",
    a2: "M740 530C770 530 770 448 800 448",
    b2: "M740 530C770 530 770 611 800 611",
    a3: "M1230 448C1265 448 1265 530 1300 530",
    b3: "M1230 611C1265 611 1265 530 1300 530",
  };
  let tok = null;
  const live = new Set();

  function place(t, key, dist) {
    t.style.offsetPath = `path("${SEG[key]}")`;
    t.style.offsetDistance = `${dist}%`;
  }

  function hideAll() {
    if (tok) TLUI.cancel(tok);
    tok = null;
    live.forEach((a) => a.cancel());
    live.clear();
    [A, B].forEach((t) => { t.classList.remove("show"); t.querySelector(".tb").classList.remove("pop"); });
  }

  function ride(t, key, from, to, ms, delay) {
    return new Promise((resolve) => {
      const tb = t.querySelector(".tb");
      place(t, key, 0);
      glyph(t, from);
      t.classList.add("show");
      const anim = t.animate([{ offsetDistance: "0%" }, { offsetDistance: "100%" }], { duration: ms, delay: delay || 0, easing: "cubic-bezier(.65,0,.35,1)", fill: "both" });
      live.add(anim);
      const sw = setTimeout(() => { glyph(t, to); tb.classList.add("pop"); setTimeout(() => tb.classList.remove("pop"), 260); }, (delay || 0) + ms * 0.55);
      const done = () => { clearTimeout(sw); live.delete(anim); t.classList.remove("show"); resolve(); };
      anim.onfinish = () => setTimeout(done, 160);
      anim.oncancel = () => { clearTimeout(sw); resolve(); };
    });
  }

  function step(s) {
    hideAll();
    tok = TLUI.token();
    if (s === 1) {
      place(A, "ab", 0); glyph(A, "i-lock");
      A.classList.add("show");
    } else if (s === 2) {
      ride(A, "ab", "i-lock", "i-scan", 560);
    } else if (s === 3) {
      ride(A, "a2", "i-scan", "i-clock", 560);
    } else if (s === 4) {
      ride(B, "b2", "i-scan", "i-spark", 560);
    } else if (s === 5) {
      ride(A, "a3", "i-clock", "i-shield", 560);
      ride(B, "b3", "i-spark", "i-shield", 560, 80);
    }
  }

  slide.addEventListener("tl:step", (e) => {
    const d = e.detail || {};
    if (d.mode === "forward" && !d.reduce && !TLUI.reduced() && d.step >= 1 && !d.entered) step(d.step);
    else hideAll();
  });
  slide.addEventListener("tl:leave", hideAll);
  slide.addEventListener("tl:final", hideAll);
})();
