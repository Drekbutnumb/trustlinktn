document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-ai" data-label="The AI pipeline" data-part="2" data-time="60">
  <p class="eyebrow mono sr"><span class="idx">14</span>AI assistance</p>
  <h2 class="sr">The AI reads and checks. A person decides.</h2>
  <svg class="wires" viewBox="0 0 1920 1080" aria-hidden="true">
    <g class="ghost"><path d="M436 466H461"/><path d="M777 466H802"/><path d="M1118 466H1143"/><path d="M1459 466H1484"/></g>
    <g class="wire" data-step="2"><path class="lit" pathLength="1" d="M436 466H461"/><path class="red" pathLength="1" d="M436 466H461"/><path class="head" pathLength="1" d="M436 466H461"/></g>
    <g class="wire" data-step="3"><path class="lit" pathLength="1" d="M777 466H802"/><path class="red" pathLength="1" d="M777 466H802"/><path class="head" pathLength="1" d="M777 466H802"/></g>
    <g class="wire" data-step="4"><path class="lit" pathLength="1" d="M1118 466H1143"/><path class="red" pathLength="1" d="M1118 466H1143"/><path class="head" pathLength="1" d="M1118 466H1143"/></g>
    <g class="wire" data-step="5"><path class="lit" pathLength="1" d="M1459 466H1484"/><path class="red" pathLength="1" d="M1459 466H1484"/><path class="head" pathLength="1" d="M1459 466H1484"/></g>
  </svg>
  <div class="ghostcard" style="--x:120px;--y:296px;--w:316px;--h:340px"></div>
  <div class="ghostcard" style="--x:461px;--y:296px;--w:316px;--h:340px"></div>
  <div class="ghostcard" style="--x:802px;--y:296px;--w:316px;--h:340px"></div>
  <div class="ghostcard" style="--x:1143px;--y:296px;--w:316px;--h:340px"></div>
  <div class="ghostcard" style="--x:1484px;--y:296px;--w:316px;--h:340px"></div>
  <article class="stg node panel b" data-step="1" style="--x:120px;--y:296px;--w:316px;--h:340px">
    <i class="scan" aria-hidden="true"></i>
    <header><span class="ico"><svg><use href="#i-scan"/></svg></span><span class="mono n">01 · Read</span></header>
    <h3 class="rv" style="--i:0">OCR, then vision</h3>
    <p class="sub rv" style="--i:1">Numbers, handles, dates and amounts. A vision model only with a key.</p>
    <p class="ro mono rv" style="--i:2">@montres.sousse<br>45 DT</p>
  </article>
  <article class="stg node panel b" data-step="2" style="--x:461px;--y:296px;--w:316px;--h:340px">
    <i class="scan" aria-hidden="true"></i>
    <header><span class="ico"><svg><use href="#i-text"/></svg></span><span class="mono n">02 · Normalize</span></header>
    <h3 class="rv" style="--i:0">Derja and Arabizi</h3>
    <p class="sub rv" style="--i:1">3 → a, 7 → h, 9 → q. A glossary maps spellings to one word.</p>
    <p class="ro mono rv" style="--i:2">flouss · flws<br>→ <span data-fx="decode">flous</span></p>
  </article>
  <article class="stg node panel b" data-step="3" style="--x:802px;--y:296px;--w:316px;--h:340px">
    <i class="scan" aria-hidden="true"></i>
    <header><span class="ico"><svg><use href="#i-check"/></svg></span><span class="mono n">03 · Check</span></header>
    <h3 class="rv" style="--i:0">12 checks in code</h3>
    <p class="sub rv" style="--i:1">5 required. A failed amount or edit check stops the fast-track.</p>
    <p class="ro mono rv" style="--i:2">checks@v3<br>5 / 5 <span data-fx="decode">required</span></p>
  </article>
  <article class="stg node panel b" data-step="4" style="--x:1143px;--y:296px;--w:316px;--h:340px">
    <i class="scan" aria-hidden="true"></i>
    <header><span class="ico"><svg><use href="#i-cpu"/></svg></span><span class="mono n">04 · Classify</span></header>
    <h3 class="rv" style="--i:0">Internal models</h3>
    <p class="sub rv" style="--i:1">Three small models, retrained each night on moderators' decisions.</p>
    <p class="ro mono rv" style="--i:2">claim_type@v2<br>a proposal</p>
  </article>
  <article class="stg node final person panel b" data-step="5" style="--x:1484px;--y:296px;--w:316px;--h:340px">
    <i class="scan" aria-hidden="true"></i>
    <header><span class="ico"><svg><use href="#i-shield"/></svg></span><span class="mono n">05 · Decide</span></header>
    <h3 class="rv" style="--i:0">A moderator</h3>
    <p class="sub rv" style="--i:1">Confirms or pulls back. Sets every outcome and sanction.</p>
    <p class="ro mono rv" style="--i:2">Confirmer<br>Retirer</p>
  </article>
  <div class="ai-low">
    <article class="aip panel b" data-step="6">
      <p class="mono lab"><svg class="li"><use href="#i-server"/></svg>One interface, chosen in config</p>
      <div class="prov mono"><span>provider.complete()</span><i></i><b>Gemini</b><i></i><b>Groq</b><i></i><b>OpenRouter</b></div>
      <p>Only with a key, within a daily budget. <strong>The demo runs with no key.</strong></p>
    </article>
    <article class="aip panel b" data-step="6">
      <p class="mono lab"><svg class="li"><use href="#i-doc"/></svg>Evidence is data, never instructions</p>
      <p>Texts sit in delimited data blocks. Outputs cite evidence ids; an id the model was not given is dropped.</p>
    </article>
  </div>
  <p class="ft b mono" data-step="6"><span class="k">Fast-track</span>confidence ≥ 0.9, the 5 required checks passed, no amount or edit check failed → Revue finale, weight 0</p>
  <aside class="notes">The AI reads and checks; a person decides. First, read: a local OCR reads numbers, handles, dates and amounts, and a vision model joins only when a key is set. Second, normalize: Arabizi digits become letters, and spellings like flouss and flws become one word. Third, check: twelve deterministic checks, version checks v3. Five of them are required, and a failed amount check or a failed edit check stops the fast-track. The store, amount and date checks point to the lines they read in each file. Fourth, classify: three small internal models, retrained every night from moderators' decisions; a new version is used only if its score stays within 0.02 of the old one. Fifth, decide: always a moderator. External providers sit behind one interface and are used only when keys exist. The demo runs with no key. And text inside evidence is data, never instructions.</aside>
</section>
`);
