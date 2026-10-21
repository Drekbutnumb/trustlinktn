document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-q" id="q3" data-label="Defamation and privacy" data-part="5" data-time="0" data-appendix>
  <style>
    #q3 .lw{display:grid;grid-template-columns:1fr 540px;gap:70px;align-items:start}
    #q3 .qlist{margin-top:26px}
    #q3 .qlist li{grid-template-columns:270px 1fr;padding:21px 0;font-size:26px;line-height:1.32}
    #q3 .qlist li .mono{font-size:22px}
    #q3 .side{display:flex;flex-direction:column;gap:20px;margin-top:26px}
    #q3 .card{display:flex;flex-direction:column;gap:14px;padding:22px 24px;border:1px solid var(--ui-line);border-radius:20px;background:var(--ui-panel);box-shadow:var(--ui-shadow)}
    #q3 .card .ui-eyebrow{display:flex;align-items:center;gap:12px}
    #q3 .card .ui-eyebrow svg{width:24px;height:24px;fill:none;stroke:var(--ui-text);stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
    #q3 .ui-text{font-size:27px;line-height:1.4;min-height:114px}
    #q3 .ui-mask.fixed{min-width:3.2em}
    #q3 .hid{display:flex;flex-wrap:wrap;gap:8px}
    #q3 .hid .ui-chip{font-size:22px;padding:3px 12px}
    #q3 .hid .ui-chip svg{width:22px;height:22px}
    #q3 .vf{display:flex;align-items:center;gap:12px;font-size:25px;font-weight:600;line-height:1.3}
    #q3 .vf i{flex:none;display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:var(--ui-ink)}
    #q3 .vf svg{width:20px;height:20px;fill:none;stroke:var(--ui-on-ink);stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
    #q3 .ui-field{min-height:66px;font-family:var(--fs);font-weight:400;font-size:26px;color:var(--ui-faint)}
    #q3 .lk2{align-self:flex-start;font-size:24px;padding:5px 16px}
    #q3 .lk2 svg{stroke:var(--red-text)}
  </style>
  <p class="eyebrow mono sr"><span class="idx">Q3</span>Appendix · Law</p>
  <h2 class="sr" data-vt="q3">Defamation and privacy, Law 2004-63?</h2>
  <div class="lw sr">
    <ul class="qlist">
      <li><span class="mono">Facts, not labels</span>Counts, dates and outcomes. Label words are refused in every text.</li>
      <li><span class="mono">A right of reply</span>The same thread, with evidence and deadlines. A resolved outcome needs both parties; a moderator's outcome needs a written reason.</li>
      <li><span class="mono">Masked copies</span>Names, numbers, addresses and faces hidden, checked by a moderator. Originals stay private.</li>
      <li><span class="mono">People never listed</span>Buyers, delivery agents and numbers are lookup-only: never listed, suggested or ranked.</li>
      <li><span class="mono">Before any launch</span>A declared data processing under Organic Law No. 2004-63, and a moderation team.</li>
    </ul>
    <div class="side ui">
      <div class="card">
        <span class="ui-eyebrow"><svg><use href="#i-eye"/></svg>Copie publique</span>
        <p class="ui-text">Commandit robe taille L, el commande b esmi <span class="ui-mask fixed is-on">&nbsp;</span>. El livreur 3ayatli men <span class="ui-mask mlive">55 123 456</span> 9bal ma ywassel.</p>
        <div class="hid"><span class="ui-chip"><svg><use href="#i-eye"/></svg>names</span><span class="ui-chip"><svg><use href="#i-eye"/></svg>numbers</span><span class="ui-chip"><svg><use href="#i-eye"/></svg>addresses</span><span class="ui-chip"><svg><use href="#i-eye"/></svg>faces</span></div>
        <div class="vf b" data-step="1"><i><svg><use href="#i-check"/></svg></i>Vérifiée par un modérateur.</div>
      </div>
      <div class="card b" data-step="2">
        <span class="ui-eyebrow"><svg><use href="#i-users"/></svg>Personnes</span>
        <div class="ui-field"><svg viewBox="0 0 24 24"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/></svg>Collez un lien ou un numéro</div>
        <span class="ui-chip lk2"><svg><use href="#i-lock"/></svg>consultation seulement</span>
      </div>
    </div>
  </div>
  <button type="button" class="backlink mono" data-go="qa"><svg class="li"><use href="#i-back"/></svg>All questions</button>
  <aside class="notes">The design avoids accusing anyone. The platform shows facts, never labels, and label words are refused in every text. The reported side has a right of reply in the same thread, with evidence and deadlines, and an outcome needs both parties or a moderator's written reason. Public copies are masked and checked by a moderator; originals stay private. Private people are never listed: they can only be looked up by someone who already knows the full number. And before any real launch, the processing must be declared under Organic Law 2004-63.</aside>
</section>
`);
(() => {
  const slide = document.currentScript.previousElementSibling;
  const live = slide.querySelector(".ui-mask.mlive");
  TLUI.seq(slide, [
    {
      settle(on) { live.classList.toggle("is-on", on); },
      async play(ctx) {
        if (!(await ctx.wait(350))) return;
        await ctx.mask(live);
      },
    },
    { settle() { return; } },
  ]);
})();
