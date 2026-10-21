document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-results ui" data-label="Quality" data-part="3" data-time="45">
  <style>
    .s-results .q20-leg{position:absolute;left:120px;top:282px;display:flex;align-items:center;gap:14px;font-size:22px;letter-spacing:0;text-transform:none;color:var(--faint)}
    .s-results .q20-leg i{width:10px;height:10px;border-radius:50%;background:var(--red);box-shadow:0 0 14px var(--red-glow)}
    .s-results .q20-hero{position:absolute;right:120px;top:140px;display:flex;flex-direction:column;align-items:flex-end}
    .s-results .q20-hero .lab{margin-bottom:20px}
    .s-results .q20-hero strong{font:600 120px/1 var(--fd);letter-spacing:-.05em;min-width:480px;text-align:right;font-variant-numeric:tabular-nums}
    .s-results .q20-ms{position:absolute;left:120px;right:120px;top:324px;display:grid;grid-template-columns:repeat(4,1fr);gap:44px}
    .s-results .q20-m{position:relative;padding-top:20px;display:grid;align-content:start}
    .s-results .q20-m::before{content:"";position:absolute;left:0;right:0;top:0;height:2px;background:var(--trace);transition:background-color .4s}
    .s-results .q20-m.now::before{background:var(--red)}
    .s-results .q20-m .lab{display:flex;align-items:center;gap:12px}
    .s-results .q20-m .lab::before{content:"";width:14px;height:14px;border-radius:3px;background:var(--c)}
    .s-results .q20-m .big{font:600 88px/1 var(--fd);letter-spacing:-.05em;margin:18px 0 18px -3px;white-space:nowrap;font-variant-numeric:tabular-nums}
    .s-results .q20-m .big small{font:500 44px var(--fd);letter-spacing:-.03em;color:var(--muted);margin-left:10px}
    .s-results .q20-m .what{font-size:24px;line-height:1.3;color:var(--muted);text-wrap:balance}
    .s-results .q20-wall{position:absolute;left:120px;top:574px;width:1680px;height:213px}
    .s-results .q20-wall .matrix-dots{left:0;top:0;width:1680px}
    .s-results .q20-wall .seglabels{left:0;top:224px;width:1680px;height:34px}
    .s-results .q20-wall .seglabels div{display:flex;flex-direction:column;align-items:flex-start;gap:6px}
    .s-results .q20-wall .seglabels i{display:block;height:2px;background:var(--hair2);border-radius:1px;transition:background-color .4s}
    .s-results .q20-wall .seglabels div.now i{background:var(--red)}
    .s-results .q20-wall .seglabels b{font:600 22px var(--fm);color:var(--muted);transition:color .4s}
    .s-results .q20-wall .seglabels div.now b{color:var(--red-text)}
    .s-results .q20-trip{position:absolute;left:0;top:0;width:14px;height:14px;margin:-5px 0 0 -5px;border-radius:3px;background:var(--red);box-shadow:0 0 18px 4px var(--red-glow);opacity:0;transform:scale(.4);transition:opacity .3s,transform .4s var(--ease);pointer-events:none}
    .s-results .q20-trip::after{content:"";position:absolute;inset:-12px;border-radius:50%;border:2px solid var(--red);opacity:0}
    .s-results .q20-trip.hit{opacity:1;transform:none}
    .s-results .q20-trip.hit::after{animation:ping 1.3s var(--ease) infinite}
    .s-results .q20-toast{position:absolute;display:flex;flex-direction:column;gap:2px;padding:12px 18px;border:1.5px solid var(--red);border-radius:14px;background:var(--ui-panel);box-shadow:var(--ui-shadow);font-family:var(--fm);font-weight:500;font-size:22px;line-height:1.3;color:var(--ui-text);opacity:0;transform:translateY(8px);transition:opacity .3s,transform .4s var(--ease);pointer-events:none;z-index:3}
    .s-results .q20-toast.show{opacity:1;transform:none}
    .s-results .q20-toast b{font-weight:600;color:var(--red-text)}
    .s-results .q20-toast small{font-size:22px;color:var(--ui-muted)}
    .s-results .q20-guards{position:absolute;left:120px;right:120px;top:850px;display:grid;grid-template-columns:216px repeat(8,1fr);gap:12px;align-items:stretch}
    .s-results .q20-gh{display:flex;flex-direction:column;gap:6px;padding-right:8px}
    .s-results .q20-gh .lab{letter-spacing:0;white-space:nowrap}
    .s-results .q20-gh p{font-size:24px;line-height:1.25;font-weight:500;color:var(--text)}
    .s-results .q20-g{position:relative;display:flex;flex-direction:column;gap:10px;padding:12px 14px;border:1px solid var(--ui-line);border-radius:16px;background:var(--ui-panel);transition:border-color .3s}
    .s-results .q20-g .gt{display:flex;align-items:center;gap:8px}
    .s-results .q20-g .gt svg.g{width:26px;height:26px;fill:none;stroke:var(--ui-text);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    .s-results .q20-g .r{font-family:var(--fm);font-weight:500;font-size:22px;color:var(--ui-faint)}
    .s-results .q20-g .tk{position:relative;margin-left:auto;flex:none;width:32px;height:32px;border-radius:50%;border:2px solid var(--ui-line-hi);transition:background-color .3s,border-color .3s}
    .s-results .q20-g .tk svg{position:absolute;left:50%;top:50%;width:20px;height:20px;margin:-10px 0 0 -10px;fill:none;stroke:var(--ui-on-ink);stroke-width:3;stroke-linecap:round;stroke-linejoin:round;opacity:0;transform:scale(.6);transition:opacity .25s,transform .35s var(--ease)}
    .s-results .q20-g.on .tk{background:var(--ui-ink);border-color:var(--ui-ink)}
    .s-results .q20-g.on .tk .ck{opacity:1;transform:none}
    .s-results .q20-g.bad{border-color:var(--red)}
    .s-results .q20-g.bad .tk{background:var(--red);border-color:var(--red)}
    .s-results .q20-g.bad .tk .ck{opacity:0}
    .s-results .q20-g.bad .tk .xx{opacity:1;transform:none;stroke:#fff}
    .s-results .q20-g p{font-size:22px;line-height:1.2;font-weight:600;letter-spacing:-.01em;color:var(--ui-text)}
    @media (prefers-reduced-motion:reduce){
      .s-results .q20-m::before,.s-results .q20-g,.s-results .q20-g .tk,.s-results .q20-g .tk svg{transition:none}
    }
  </style>
  <p class="eyebrow mono sr"><span class="idx">20</span>Quality</p>
  <h2 class="sr">Every rule is guarded by a test.</h2>
  <p class="q20-leg mono sr"><i></i>Each dot is one test · all passing on 20 October 2026</p>
  <div class="q20-hero sr"><span class="mono lab">Automated tests</span><strong data-total="0|3678|6381|6829|7822">7,822</strong></div>
  <div class="q20-ms">
    <article class="q20-m b" data-step="1" style="--c:var(--m1)"><p class="mono lab">Backend · pytest</p><p class="big"><span data-fx="count" data-to="3678">3,678</span></p><p class="what">784 unit · 2,894 integration</p></article>
    <article class="q20-m b" data-step="2" style="--c:var(--m2)"><p class="mono lab">Website · Vitest</p><p class="big"><span data-fx="count" data-to="2703">2,703</span></p><p class="what">Every feature ships with tests</p></article>
    <article class="q20-m b" data-step="3" style="--c:var(--m3)"><p class="mono lab">End-to-end · Playwright</p><p class="big"><span data-fx="count" data-to="448">448</span></p><p class="what">Real browser, real backend, demo data</p></article>
    <article class="q20-m b" data-step="4" style="--c:var(--m4)"><p class="mono lab">Phone app · Jest</p><p class="big"><span data-fx="count" data-to="961">961</span><small>+ 32</small></p><p class="what">961 unit in 78 suites · 32 flows on the web build</p></article>
  </div>
  <div class="q20-wall">
    <canvas class="matrix-dots" data-matrix="3678,2703,448,993" data-rows="32" data-gap="2" aria-hidden="true"></canvas>
    <i class="q20-trip" data-step="6" aria-hidden="true"></i>
    <div class="q20-toast" aria-hidden="true"><b>✗ FAILED · illustration</b><span>No AI code sets an outcome or a sanction</span><small>R5 · The AI assists</small></div>
    <div class="seglabels" aria-hidden="true">
      <div data-suite="0" data-step="1"><i></i><b>pytest</b></div>
      <div data-suite="1" data-step="2"><i></i><b>vitest</b></div>
      <div data-suite="2" data-step="3"><i></i><b>e2e</b></div>
      <div data-suite="3" data-step="4"><i></i><b>app</b></div>
    </div>
  </div>
  <div class="q20-guards b" data-step="5">
    <div class="q20-gh"><span class="mono lab">Guarantee tests</span><p>One per rule, across the whole API</p></div>
    <div class="q20-g on"><div class="gt"><svg class="g"><use href="#i-photo"/></svg><span class="r">R1</span><span class="tk"><svg class="ck" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg><svg class="xx" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></span></div><p>Evidence is mandatory</p></div>
    <div class="q20-g on"><div class="gt"><svg class="g"><use href="#i-text"/></svg><span class="r">R2</span><span class="tk"><svg class="ck" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg><svg class="xx" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></span></div><p>Facts, never labels</p></div>
    <div class="q20-g on"><div class="gt"><svg class="g"><use href="#i-reply"/></svg><span class="r">R3</span><span class="tk"><svg class="ck" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg><svg class="xx" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></span></div><p>Controlled threads</p></div>
    <div class="q20-g on"><div class="gt"><svg class="g"><use href="#i-eye"/></svg><span class="r">R4</span><span class="tk"><svg class="ck" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg><svg class="xx" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></span></div><p>Public vs private</p></div>
    <div class="q20-g on"><div class="gt"><svg class="g"><use href="#i-spark"/></svg><span class="r">R5</span><span class="tk"><svg class="ck" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg><svg class="xx" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></span></div><p>The AI assists</p></div>
    <div class="q20-g on"><div class="gt"><svg class="g"><use href="#i-scale"/></svg><span class="r">R6</span><span class="tk"><svg class="ck" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg><svg class="xx" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></span></div><p>Two-sided</p></div>
    <div class="q20-g on"><div class="gt"><svg class="g"><use href="#i-lock"/></svg><span class="r">R7</span><span class="tk"><svg class="ck" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg><svg class="xx" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></span></div><p>Protected data</p></div>
    <div class="q20-g on"><div class="gt"><svg class="g"><use href="#i-key"/></svg><span class="r">R8</span><span class="tk"><svg class="ck" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg><svg class="xx" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg></span></div><p>An internal score</p></div>
  </div>
  <aside class="notes">Every part is covered by automated tests, all passing on the merged code of the twentieth of October. Three thousand six hundred seventy-eight backend tests: seven hundred eighty-four unit tests and two thousand eight hundred ninety-four integration tests on a real database. Two thousand seven hundred and three unit tests for the website, and four hundred forty-eight end-to-end tests in a real browser, on the real backend with the demo data, at desktop and phone size and through the guide. And for the phone app, nine hundred sixty-one unit tests and thirty-two flows on its web build. Each dot here is one test: seven thousand eight hundred twenty-two in total. Each hard rule has its own guarantee test that runs across the whole API.</aside>
</section>
`);
(() => {
  const slide = document.currentScript.previousElementSibling;
  const $ = (s) => slide.querySelector(s);
  const $$ = (s) => [...slide.querySelectorAll(s)];
  const rows = 32;
  const gap = 2;
  const sizes = [3678, 2703, 448, 993];
  const cols = sizes.map((n) => Math.ceil(n / rows));
  const span = cols.reduce((a, c) => a + c, 0) + gap * (sizes.length - 1);
  const pitch = 1680 / span;
  const dot = pitch * 0.66;
  const starts = [];
  let acc = 0;
  cols.forEach((c) => { starts.push(acc); acc += c + gap; });
  $$(".seglabels div").forEach((d, k) => {
    d.querySelector("i").style.width = `${(cols[k] * pitch - (pitch - dot)).toFixed(1)}px`;
  });
  const guards = $$(".q20-g");
  const trip = $(".q20-trip");
  const toast = $(".q20-toast");
  const tc = 38;
  const tr = 11;
  trip.style.left = `${((starts[0] + tc) * pitch + dot / 2).toFixed(1)}px`;
  trip.style.top = `${(tr * pitch + dot / 2).toFixed(1)}px`;
  toast.style.left = `${((starts[0] + tc) * pitch + 40).toFixed(1)}px`;
  toast.style.top = `${(tr * pitch - 10).toFixed(1)}px`;

  TLUI.seq(slide, [
    null, null, null, null,
    {
      settle(on) { guards.forEach((g) => { g.classList.toggle("on", on); g.classList.remove("bad"); }); },
      async play(ctx) {
        for (const g of guards) {
          if (!(await ctx.wait(150))) return;
          g.classList.add("on");
        }
        await ctx.wait(350);
      },
    },
    {
      settle() {
        trip.classList.remove("hit");
        toast.classList.remove("show");
        guards[4].classList.remove("bad");
      },
      async play(ctx) {
        trip.classList.add("hit");
        if (!(await ctx.wait(700))) return;
        guards[4].classList.add("bad");
        toast.classList.add("show");
        if (!(await ctx.wait(2800))) return;
        guards[4].classList.remove("bad");
        toast.classList.remove("show");
        if (!(await ctx.wait(400))) return;
        trip.classList.remove("hit");
        await ctx.wait(400);
      },
    },
  ]);
})();
