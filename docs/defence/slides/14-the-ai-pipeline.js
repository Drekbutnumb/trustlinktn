document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-ai" data-label="The AI pipeline" data-part="2" data-time="60">
  <style>
    .s-ai .stg{padding:18px 20px}
    .s-ai .stg header{margin-bottom:8px}
    .s-ai .stg header{gap:6px}
    .s-ai .stg header .tagdemo{margin-left:auto;font-size:22px;letter-spacing:0;padding:1px 8px}
    .s-ai .stg .ico{width:40px;height:40px;border-radius:11px}
    .s-ai .stg .ico svg{width:22px;height:22px}
    .s-ai .stg h3{font-size:28px;line-height:1.1;margin-top:2px;white-space:nowrap}
    .s-ai .stg .sub{font-size:24px;line-height:1.3;margin-top:6px;color:var(--muted)}
    .s-ai .mn{margin-top:auto;display:flex;flex-direction:column;gap:8px;color:var(--ui-text)}
    .s-ai .ui-it{transition:opacity .45s var(--ease),transform .55s var(--ease)}
    .s-ai .ui-it.is-off{opacity:0;transform:translateY(8px)}
    .s-ai .m1 .ui-bubble{align-self:flex-start;max-width:100%;padding:34px 14px 8px;font-size:22px;line-height:1.3;border-radius:14px}
    .s-ai .m1 .ui-ocr{white-space:nowrap}
    .s-ai .m1 .ui-ocr .tag{font-style:normal;left:-6px;margin-bottom:2px;font-size:22px;line-height:1.15}
    .s-ai .m1 .o1 .tag{left:auto;right:-8px}
    .s-ai .m2{justify-content:center;gap:14px}
    .s-ai .nrow{display:flex;align-items:center}
    .s-ai .nrow .ins{display:flex;flex-direction:column;gap:6px}
    .s-ai .nrow .ui-chip{padding:2px 12px;font-size:22px}
    .s-ai .nrow .mg{flex:none;align-self:stretch;width:40px;position:relative;margin:0 4px 0 0}
    .s-ai .nrow .mg::before{content:"";position:absolute;left:4px;width:16px;top:15px;bottom:15px;border:2px solid var(--trace);border-left:0;border-radius:0 10px 10px 0}
    .s-ai .nrow .mg::after{content:"";position:absolute;left:20px;right:2px;top:50%;height:2px;margin-top:-1px;background:var(--trace)}
    .s-ai .nrow.one .mg::before{display:none}
    .s-ai .nrow.one .mg::after{left:4px}
    .s-ai .nrow .out{position:relative;border-color:var(--ui-text);background:var(--ui-panel);font-weight:600;padding:2px 12px}
    .s-ai .nrow .out::before{content:"";position:absolute;left:-9px;top:50%;margin-top:-5px;border:5px solid transparent;border-left:7px solid var(--red);border-right:0}
    .s-ai .chk{list-style:none;margin-top:8px;display:grid;gap:0;letter-spacing:0}
    .s-ai .chk li{display:grid;grid-template-columns:22px 1fr 22px;align-items:center;column-gap:10px;height:27px;font-size:22px;line-height:1;color:var(--soft)}
    .s-ai .chk .tk{display:grid;place-items:center;width:22px;height:22px;border-radius:50%;border:1.5px solid var(--hair2);opacity:.55;transition:opacity .3s var(--ease),background-color .3s var(--ease),border-color .3s var(--ease)}
    .s-ai .chk .tk svg{width:14px;height:14px;fill:none;stroke:var(--bg);stroke-width:3.2;stroke-linecap:round;stroke-linejoin:round;opacity:0;transition:opacity .3s}
    .s-ai .chk li.ok .tk{opacity:1;background:var(--text);border-color:var(--text)}
    .s-ai .chk li.ok .tk svg{opacity:1}
    .s-ai .chk li.ok{color:var(--text)}
    .s-ai .chk .fl{width:22px;height:22px;fill:none;stroke:var(--faint);stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
    .s-ai .chk li.blk .fl{stroke:var(--red-text)}
    .s-ai .cfoot{display:flex;justify-content:space-between;align-items:center;margin-top:10px;padding-top:10px;border-top:1px solid var(--hair);font-size:22px;letter-spacing:0;text-transform:none;color:var(--soft)}
    .s-ai .cfoot b{font-weight:500;color:var(--text);display:inline-block;min-width:.65em;text-align:center}
    .s-ai .clegend{display:flex;gap:22px;margin-top:6px;font-size:22px;letter-spacing:0;text-transform:none;color:var(--faint)}
    .s-ai .clegend span{display:inline-flex;align-items:center;gap:6px}
    .s-ai .clegend svg{width:22px;height:22px;fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
    .s-ai .clegend .w svg{stroke:var(--red-text)}
    .s-ai .m4{align-items:flex-start;gap:0}
    .s-ai .m4 .ui-chip{padding:2px 12px;border-color:var(--ui-line-hi)}
    .s-ai .m4 .dn{display:block;width:2px;height:20px;margin:4px 0 4px 22px;background:var(--trace);position:relative}
    .s-ai .m4 .dn::after{content:"";position:absolute;left:-4px;bottom:0;width:8px;height:8px;border-right:2px solid var(--red);border-bottom:2px solid var(--red);transform:rotate(45deg)}
    .s-ai .m4 .prop{align-self:stretch;display:flex;flex-direction:column;gap:2px;padding:8px 12px;border:1.5px dashed var(--ui-line-hi);border-radius:14px;background:var(--ui-well)}
    .s-ai .m4 .prop b{font-size:22px;font-weight:600;line-height:1.25;color:var(--ui-text)}
    .s-ai .m4 .prop span{font-size:22px;color:var(--ui-muted)}
    .s-ai .m5{gap:6px}
    .s-ai .m5 .ui-state{align-self:flex-start;white-space:normal;font-size:22px;line-height:1.2;padding:5px 12px;gap:8px;text-align:left}
    .s-ai .m5 .ui-state svg{width:22px;height:22px;flex:none}
    .s-ai .m5 .wt{font-family:var(--fs);font-weight:500;font-size:22px;letter-spacing:0;color:var(--ui-muted)}
    .s-ai .m5 .btns{display:flex;gap:6px;margin-top:2px}
    .s-ai .m5 .ui-btn{height:48px;padding:0 12px;font-size:22px;gap:8px}
    .s-ai .m5 .ui-btn.dim{opacity:.4}
    .s-ai .m5 .ui-btn.hover{box-shadow:0 0 0 5px rgba(231,0,19,.2)}
    .s-ai .stg.person{border-color:var(--red-line)}
    .s-ai .ai-low{display:block;position:static}
    .s-ai .aip{position:absolute;top:684px;height:222px;width:600px;padding:18px 28px}
    .s-ai .aip.left{left:120px}
    .s-ai .aip.right{left:1200px}
    .s-ai .aip .lab{font-size:22px;color:var(--soft)}
    .s-ai .aip .prov{margin-top:10px;gap:8px;font-size:22px}
    .s-ai .aip .prov+.prov{margin-top:8px}
    .s-ai .aip p:not(.lab){font-size:26px;line-height:1.3;color:var(--soft);margin-top:12px}
    .s-ai .aip strong{color:var(--text)}
    .s-ai .ids{display:flex;align-items:center;flex-wrap:wrap;gap:8px 10px;margin-top:12px;font-size:22px;color:var(--ui-muted)}
    .s-ai .ids .ui-chip{padding:2px 14px}
    .s-ai .ids .ui-chip.drop{border-style:dashed;border-color:var(--red-text);color:var(--red-text);text-decoration:line-through}
    .s-ai .ids .arrow{color:var(--faint)}
    .s-ai .ids .dt{color:var(--red-text);font-family:var(--fm)}
    .s-ai .ft{top:922px;height:58px;padding:0 24px;font-size:22px}
    .s-ai .stg.ctr .sub{margin-top:6px}
  </style>
  <p class="eyebrow mono sr"><span class="idx">14</span>AI assistance</p>
  <h2 class="sr">The AI reads and checks. A person decides.</h2>
  <svg class="wires" viewBox="0 0 1920 1080" aria-hidden="true">
    <g class="ghost"><path d="M410 480H430"/><path d="M720 480H740"/><path d="M1180 480H1200"/><path d="M1490 480H1510"/></g>
    <g class="wire" data-step="2"><path class="lit" pathLength="1" d="M410 480H430"/><path class="red" pathLength="1" d="M410 480H430"/><path class="head" pathLength="1" d="M410 480H430"/></g>
    <g class="wire" data-step="3"><path class="lit" pathLength="1" d="M720 480H740"/><path class="red" pathLength="1" d="M720 480H740"/><path class="head" pathLength="1" d="M720 480H740"/></g>
    <g class="wire" data-step="4"><path class="lit" pathLength="1" d="M1180 480H1200"/><path class="red" pathLength="1" d="M1180 480H1200"/><path class="head" pathLength="1" d="M1180 480H1200"/></g>
    <g class="wire" data-step="5"><path class="lit" pathLength="1" d="M1490 480H1510"/><path class="red" pathLength="1" d="M1490 480H1510"/><path class="head" pathLength="1" d="M1490 480H1510"/></g>
  </svg>
  <div class="ghostcard" style="--x:120px;--y:296px;--w:290px;--h:368px"></div>
  <div class="ghostcard" style="--x:430px;--y:296px;--w:290px;--h:368px"></div>
  <div class="ghostcard" style="--x:740px;--y:296px;--w:440px;--h:610px"></div>
  <div class="ghostcard" style="--x:1200px;--y:296px;--w:290px;--h:368px"></div>
  <div class="ghostcard" style="--x:1510px;--y:296px;--w:290px;--h:368px"></div>
  <article class="stg node panel b ui" data-step="1" style="--x:120px;--y:296px;--w:290px;--h:368px">
    <i class="scan" aria-hidden="true"></i>
    <header><span class="ico"><svg><use href="#i-scan"/></svg></span><span class="mono n">01 · Read</span><span class="tagdemo mono">démo</span></header>
    <h3 class="rv" style="--i:0">OCR, then vision</h3>
    <p class="sub rv" style="--i:1">Numbers, handles, dates, amounts.</p>
    <div class="mn m1">
      <div class="ui-bubble them">Oui, <span class="ui-ocr on o1"><i class="tag">montant</i>45 DT</span></div>
      <div class="ui-bubble them"><span class="ui-ocr on o2"><i class="tag">boutique</i>@montres.sousse</span></div>
    </div>
  </article>
  <article class="stg node panel b ui" data-step="2" style="--x:430px;--y:296px;--w:290px;--h:368px">
    <i class="scan" aria-hidden="true"></i>
    <header><span class="ico"><svg><use href="#i-text"/></svg></span><span class="mono n">02 · Normalize</span></header>
    <h3 class="rv" style="--i:0">Derja and Arabizi</h3>
    <p class="sub rv" style="--i:1">3→a, 7→h, 9→q. One word per meaning.</p>
    <div class="mn m2">
      <div class="nrow ui-it"><div class="ins"><span class="ui-chip mono">flouss</span><span class="ui-chip mono">flws</span></div><i class="mg"></i><span class="ui-chip mono out" data-text="flous">flous</span></div>
      <div class="nrow one ui-it"><div class="ins"><span class="ui-chip mono">9bal</span></div><i class="mg"></i><span class="ui-chip mono out" data-text="qbal">qbal</span></div>
    </div>
  </article>
  <article class="stg ctr node panel b ui" data-step="3" style="--x:740px;--y:296px;--w:440px;--h:610px">
    <i class="scan" aria-hidden="true"></i>
    <header><span class="ico"><svg><use href="#i-check"/></svg></span><span class="mono n">03 · Check</span></header>
    <h3 class="rv" style="--i:0">12 checks in code</h3>
    <p class="sub rv" style="--i:1">5 required. Amount or edit failed: no fast-track.</p>
    <ol class="chk mono">
      <li class="req ok"><span class="tk"><svg><use href="#i-check"/></svg></span><span>target_in_evidence</span><svg class="fl"><use href="#i-lock"/></svg></li>
      <li class="req ok"><span class="tk"><svg><use href="#i-check"/></svg></span><span>required_evidence</span><svg class="fl"><use href="#i-lock"/></svg></li>
      <li class="req ok"><span class="tk"><svg><use href="#i-check"/></svg></span><span>evidence_not_reused</span><svg class="fl"><use href="#i-lock"/></svg></li>
      <li class="req ok"><span class="tk"><svg><use href="#i-check"/></svg></span><span>reporter_in_good_standing</span><svg class="fl"><use href="#i-lock"/></svg></li>
      <li class="req ok"><span class="tk"><svg><use href="#i-check"/></svg></span><span>facts_only_wording</span><svg class="fl"><use href="#i-lock"/></svg></li>
      <li class="ok"><span class="tk"><svg><use href="#i-check"/></svg></span><span>dates_consistent</span><i></i></li>
      <li class="blk ok"><span class="tk"><svg><use href="#i-check"/></svg></span><span>amount_in_evidence</span><svg class="fl"><use href="#i-warn"/></svg></li>
      <li class="blk ok"><span class="tk"><svg><use href="#i-check"/></svg></span><span>no_edit_signs</span><svg class="fl"><use href="#i-warn"/></svg></li>
      <li class="ok"><span class="tk"><svg><use href="#i-check"/></svg></span><span>type_confident</span><i></i></li>
      <li class="ok"><span class="tk"><svg><use href="#i-check"/></svg></span><span>screenshot_signs</span><i></i></li>
      <li class="ok"><span class="tk"><svg><use href="#i-check"/></svg></span><span>no_instruction_text</span><i></i></li>
      <li class="ok"><span class="tk"><svg><use href="#i-check"/></svg></span><span>filed_after_being_reported</span><i></i></li>
    </ol>
    <p class="cfoot mono"><span>checks@v3</span><span><b class="cn">5</b> / 5 required</span></p>
    <p class="clegend mono"><span><svg><use href="#i-lock"/></svg>required</span><span class="w"><svg><use href="#i-warn"/></svg>blocking</span></p>
  </article>
  <article class="stg node panel b ui" data-step="4" style="--x:1200px;--y:296px;--w:290px;--h:368px">
    <i class="scan" aria-hidden="true"></i>
    <header><span class="ico"><svg><use href="#i-cpu"/></svg></span><span class="mono n">04 · Classify</span></header>
    <h3 class="rv" style="--i:0">Internal models</h3>
    <p class="sub rv" style="--i:1">Three small models, retrained each night.</p>
    <div class="mn m4">
      <span class="ui-chip mono ui-it">claim_type@v2</span>
      <i class="dn ui-it" aria-hidden="true"></i>
      <div class="prop ui-it"><b>précommande jamais livrée</b><span class="mono">a proposal</span></div>
    </div>
  </article>
  <article class="stg node final person panel b ui" data-step="5" style="--x:1510px;--y:296px;--w:290px;--h:368px">
    <i class="scan" aria-hidden="true"></i>
    <header><span class="ico"><svg><use href="#i-shield"/></svg></span><span class="mono n">05 · Decide</span></header>
    <h3 class="rv" style="--i:0">A moderator</h3>
    <p class="sub rv" style="--i:1">Confirms or pulls back. Every outcome.</p>
    <div class="mn m5">
      <span class="ui-state hot st" data-state="verified"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#i-shield"/></svg><span class="stt">Vérifié par un modérateur</span></span>
      <span class="wt">counts in the score</span>
      <div class="btns"><span class="ui-btn primary sm cf">Confirmer</span><span class="ui-btn outline sm">Retirer</span></div>
    </div>
  </article>
  <article class="aip left panel b ui" data-step="6">
    <p class="mono lab"><svg class="li"><use href="#i-server"/></svg>One interface, chosen in config</p>
    <div class="prov mono"><span>provider.complete()</span></div>
    <div class="prov mono"><b>Gemini</b><i></i><b>Groq</b><i></i><b>OpenRouter</b></div>
    <p>Only with a key. <strong>The demo runs with no key.</strong></p>
  </article>
  <article class="aip right panel b ui" data-step="6">
    <p class="mono lab"><svg class="li"><use href="#i-doc"/></svg>Evidence is data, never instructions</p>
    <div class="ids mono"><span class="ui-chip mono on">P1</span><span class="ui-chip mono on">P2</span><span class="arrow">kept</span><span class="ui-chip mono drop">P9</span><span class="dt">not given: dropped</span></div>
    <p>Outputs cite evidence ids; unknown ids are dropped.</p>
  </article>
  <p class="ft b mono" data-step="6"><span class="k">Fast-track</span>confidence ≥ 0.9, the 5 required checks passed, no amount or edit check failed → Revue finale, weight 0</p>
  <aside class="notes">The AI reads and checks; a person decides. First, read: a local OCR reads numbers, handles, dates and amounts, and a vision model joins only when a key is set. Second, normalize: Arabizi digits become letters, and spellings like flouss and flws become one word. Third, check: twelve deterministic checks, version checks v3. Five of them are required, and a failed amount check or a failed edit check stops the fast-track. The store, amount and date checks point to the lines they read in each file. Fourth, classify: three small internal models, retrained every night from moderators' decisions; a new version is used only if its score stays within 0.02 of the old one. Fifth, decide: always a moderator. External providers sit behind one interface and are used only when keys exist. The demo runs with no key. And text inside evidence is data, never instructions.</aside>
</section>
`);
(() => {
  const slide = document.currentScript.previousElementSibling;
  const $ = (s) => slide.querySelector(s);
  const $$ = (s) => [...slide.querySelectorAll(s)];
  const setOff = (list, off) => list.forEach((el) => el.classList.toggle("is-off", off));
  const o1 = $(".o1");
  const o2 = $(".o2");
  const nrows = $$(".nrow");
  const outs = $$(".nrow .out");
  const checks = $$(".chk li");
  const cn = $(".cn");
  const m4 = $$(".m4 .ui-it");
  const st = $(".st");
  const stt = $(".stt");
  const wt = $(".m5 .wt");
  const cf = $(".cf");
  const retire = cf.nextElementSibling;
  const VERIFIED = { state: "verified", text: "Vérifié par un modérateur", icon: "#i-shield", weight: "counts in the score" };
  const FINAL = { state: "final", text: "Revue finale", icon: "#i-spark", weight: "weight 0" };
  const paint = (v) => {
    st.dataset.state = v.state;
    st.classList.toggle("hot", v === VERIFIED);
    st.querySelector("use").setAttribute("href", v.icon);
    stt.textContent = v.text;
    wt.textContent = v.weight;
  };
  const required = checks.filter((li) => li.classList.contains("req")).length;
  TLUI.seq(slide, [
    {
      settle(on) {
        o1.classList.toggle("on", on);
        o2.classList.toggle("on", on);
      },
      async play(ctx) {
        if (!(await ctx.wait(350))) return;
        o1.classList.add("on");
        if (!(await ctx.wait(450))) return;
        o2.classList.add("on");
        await ctx.wait(250);
      },
    },
    {
      settle(on) {
        setOff(nrows, !on);
        outs.forEach((o) => { o.textContent = o.dataset.text; });
      },
      async play(ctx) {
        if (!(await ctx.wait(300))) return;
        for (let i = 0; i < nrows.length; i += 1) {
          nrows[i].classList.remove("is-off");
          ctx.decode(outs[i], outs[i].dataset.text);
          if (!(await ctx.wait(480))) return;
        }
      },
    },
    {
      settle(on) {
        checks.forEach((li) => li.classList.toggle("ok", on));
        cn.textContent = on ? String(required) : "0";
      },
      async play(ctx) {
        if (!(await ctx.wait(300))) return;
        let n = 0;
        for (const li of checks) {
          li.classList.add("ok");
          if (li.classList.contains("req")) { n += 1; cn.textContent = String(n); }
          if (!(await ctx.wait(105))) return;
        }
        await ctx.wait(200);
      },
    },
    {
      settle(on) { setOff(m4, !on); },
      async play(ctx) {
        if (!(await ctx.wait(300))) return;
        for (const el of m4) {
          el.classList.remove("is-off");
          if (!(await ctx.wait(320))) return;
        }
      },
    },
    {
      settle(on) {
        paint(on ? VERIFIED : FINAL);
        cf.classList.remove("hover", "press");
        retire.classList.toggle("dim", on);
      },
      async play(ctx) {
        const cur = ctx.cursor();
        if (!(await ctx.wait(450))) return;
        cur.jump({ x: 1700, y: 420 }).show();
        if (!(await cur.to(cf, 700))) return;
        cf.classList.add("hover");
        if (!(await ctx.wait(260))) return;
        cf.classList.add("press");
        const ok = await cur.click();
        cf.classList.remove("press");
        if (!ok) return;
        paint(VERIFIED);
        retire.classList.add("dim");
        cf.classList.remove("hover");
        if (!(await ctx.wait(500))) return;
        cur.hide();
      },
    },
    null,
  ]);
})();
