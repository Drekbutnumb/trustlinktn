document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-method" data-label="Method" data-part="3" data-time="50">
  <style>
    .s-method .gantt{top:276px}
    .s-method .gw{fill:var(--bg);font:500 22px var(--fm);letter-spacing:0}
    .s-method.enter .gw{animation:fade .6s var(--ease) both;animation-delay:calc(var(--d,0ms) + 800ms + var(--k) * 140ms)}
    .s-method .gtile{fill:var(--panel-solid);stroke:var(--hair2);stroke-width:1.5}
    .s-method .gglyph{fill:none;stroke:var(--text);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    .s-method .gi{transition:opacity .5s var(--ease)}
    .s-method .gi.b{transition:opacity .5s var(--ease) calc(var(--k) * 140ms)}
    .s-method .gi .gtile{transition:stroke .4s var(--ease),fill .4s var(--ease)}
    .s-method .gi.go .gtile{animation:s-method-lit 1.1s var(--ease) both;animation-delay:calc(var(--k) * 140ms + 300ms)}
    .s-method .gi.go .gglyph{animation:s-method-glyph 1.1s var(--ease) both;animation-delay:calc(var(--k) * 140ms + 300ms)}
    @keyframes s-method-lit{0%,50%{stroke:var(--red);fill:var(--red-soft)}}
    @keyframes s-method-glyph{0%,50%{stroke:var(--red-text)}}
    .s-method .mrow{top:652px;gap:26px}
    .s-method .mp{height:322px;padding:22px 28px}
    .s-method .mp .lab{font-size:24px}
    .s-method .big2{font-size:104px;margin-top:10px}
    .s-method .big2 small{font-size:28px}
    .s-method .stack{height:48px;margin-top:20px}
    .s-method .stack i{font-size:24px}
    .s-method .mnote{font-size:24px;margin-top:12px}
    .s-method .cyc{gap:3px;margin-top:12px}
    .s-method .cyc li{font-size:28px;line-height:1.28}
    .s-method .cyc li::before{font-size:24px}
    .s-method .dod{gap:8px;margin-top:12px}
    .s-method .dod li{font-size:28px;line-height:1.28}
    .s-method .dod li::before{width:14px;height:8px;border-left-width:3px;border-bottom-width:3px}
  </style>
  <p class="eyebrow mono sr"><span class="idx">18</span>Method</p>
  <h2 class="sr">Scrum: six sprints over 22 weeks.</h2>
  <svg class="gantt sr" viewBox="0 0 1680 320" role="img" aria-label="Gantt chart: Sprint 1 weeks 1 to 4, Sprint 2 weeks 5 to 8, Sprint 3 weeks 9 to 11, Sprint 4 weeks 12 to 14, Sprint 5 weeks 15 to 18, Sprint 6 weeks 19 to 22.">
    <g class="gx"></g>
    <g class="gr" style="--k:0"><text class="gl" x="0" y="66"><tspan class="gs">S1</tspan> Accounts, identity, store verification</text><rect class="gb" x="440" y="44" width="223.5" height="32" rx="6"/><text class="gw" x="482" y="68" style="--k:0">wk 1–4</text></g>
    <g class="gr" style="--k:1"><text class="gl" x="0" y="112"><tspan class="gs">S2</tspan> Claims, evidence, moderation</text><rect class="gb" x="667.5" y="90" width="221.4" height="32" rx="6"/><text class="gw" x="709.5" y="114" style="--k:1">wk 5–8</text></g>
    <g class="gr" style="--k:2"><text class="gl" x="0" y="158"><tspan class="gs">S3</tspan> Public disputes, Vérifier, trust tiers</text><rect class="gb" x="892.9" y="136" width="165" height="32" rx="6"/><text class="gw" x="934.9" y="160" style="--k:2">wk 9–11</text></g>
    <g class="gr" style="--k:3"><text class="gl" x="0" y="204"><tspan class="gs">S4</tspan> AI assistance, moderation support</text><rect class="gb" x="1062" y="182" width="165" height="32" rx="6"/><text class="gw" x="1104" y="206" style="--k:3">wk 12–14</text></g>
    <g class="gr" style="--k:4"><text class="gl" x="0" y="250"><tspan class="gs">S5</tspan> Marché, orders, messages</text><rect class="gb" x="1231" y="228" width="221.5" height="32" rx="6"/><text class="gw" x="1273" y="252" style="--k:4">wk 15–18</text></g>
    <g class="gr" style="--k:5"><text class="gl" x="0" y="296"><tspan class="gs">S6</tspan> Communities, phone app, onboarding</text><rect class="gb" x="1456.5" y="274" width="223.5" height="32" rx="6"/><text class="gw" x="1498.5" y="298" style="--k:5">wk 19–22</text></g>
    <g transform="translate(430 38)"><g class="gi b" data-step="1" style="--k:0"><rect class="gtile" width="44" height="44" rx="12"/><svg class="gglyph" x="10" y="10" width="24" height="24"><use href="#i-key"/></svg></g></g>
    <g transform="translate(657.5 84)"><g class="gi b" data-step="1" style="--k:1"><rect class="gtile" width="44" height="44" rx="12"/><svg class="gglyph" x="10" y="10" width="24" height="24"><use href="#i-photo"/></svg></g></g>
    <g transform="translate(882.9 130)"><g class="gi b" data-step="1" style="--k:2"><rect class="gtile" width="44" height="44" rx="12"/><svg class="gglyph" x="10" y="10" width="24" height="24"><use href="#i-eye"/></svg></g></g>
    <g transform="translate(1052 176)"><g class="gi b" data-step="1" style="--k:3"><rect class="gtile" width="44" height="44" rx="12"/><svg class="gglyph" x="10" y="10" width="24" height="24"><use href="#i-spark"/></svg></g></g>
    <g transform="translate(1221 222)"><g class="gi b" data-step="1" style="--k:4"><rect class="gtile" width="44" height="44" rx="12"/><svg class="gglyph" x="10" y="10" width="24" height="24"><use href="#i-store"/></svg></g></g>
    <g transform="translate(1446.5 268)"><g class="gi b" data-step="1" style="--k:5"><rect class="gtile" width="44" height="44" rx="12"/><svg class="gglyph" x="10" y="10" width="24" height="24"><use href="#i-users"/></svg></g></g>
  </svg>
  <div class="mrow">
    <article class="mp panel b" data-step="1">
      <p class="mono lab">Product backlog</p>
      <p class="big2"><span data-fx="count" data-to="71">71</span><small>user stories</small></p>
      <div class="stack" aria-label="32 Must, 30 Should, 9 Could"><i style="--f:32">32 Must</i><i style="--f:30">30 Should</i><i style="--f:9">9</i></div>
      <p class="mnote mono">MoSCoW · 9 Could</p>
    </article>
    <article class="mp panel b" data-step="1">
      <p class="mono lab">Every sprint</p>
      <ol class="cyc"><li>Settle the questions</li><li>Write the contract</li><li>Services and tests</li><li>Thin routes</li><li>Screens vs drawings</li><li>Both themes, Arabic</li></ol>
    </article>
    <article class="mp panel b" data-step="2">
      <p class="mono lab">Definition of done</p>
      <ul class="dod"><li>Migration up and down</li><li>Tests exit 0</li><li>One guarantee test per rule</li><li>Both themes and Arabic</li><li>The demo data shows it</li></ul>
    </article>
  </div>
  <aside class="notes">I worked with Scrum, in six sprints over twenty-two weeks, one module per sprint, each a vertical slice from the database to the screen. The backlog had seventy-one user stories, ordered with MoSCoW: thirty-two Must, thirty Should and nine Could. Every sprint started by settling the open questions and writing a contract, then the services with their tests, thin routes, and screens compared with their drawings. A story was done only when its migration upgraded and downgraded, the tests exited with code zero, each rule had its guarantee test, both themes and Arabic worked, and the demo data showed it.</aside>
</section>
`);
