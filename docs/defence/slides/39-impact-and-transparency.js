document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-q s-impact" id="q14" data-label="Impact and transparency" data-part="5" data-time="0" data-appendix>
  <style>
    #q14 .imp{grid-template-columns:1fr 600px;gap:44px}
    #q14 .imp .qlist{margin-top:26px}
    #q14 .imp .qlist li{grid-template-columns:52px 190px 1fr;gap:16px;align-items:center;padding:19px 0;font-size:24px;line-height:1.3;transition:opacity .6s var(--ease),transform 1s var(--ease)}
    #q14 .imp .qlist li .ico{width:52px;height:52px;border-radius:14px}
    #q14 .imp .qlist li .ico svg{width:28px;height:28px}
    #q14 .imp .qlist li .mono{font-size:22px;line-height:1.25}
    #q14 .imp-side{gap:12px;margin-top:26px}
    #q14 .kc{display:flex;flex-direction:column;gap:10px;padding:16px 22px 18px;border:1px solid var(--ui-line);border-radius:20px;background:var(--ui-panel);box-shadow:var(--ui-shadow);color:var(--ui-text);transition:opacity .6s var(--ease),transform 1s var(--ease),border-color .6s var(--ease)}
    #q14 .kc.now{border-color:var(--red-line)}
    #q14 .kc .lab{display:flex;align-items:center;font-size:22px;color:var(--ui-muted)}
    #q14 .kc .lab svg{width:24px;height:24px;stroke:var(--ui-text)}
    #q14 .kc .vz{display:flex;align-items:center;gap:12px;min-height:46px}
    #q14 .kc p:not(.lab){margin:0;font-size:22px;line-height:1.32;color:var(--ui-muted)}
    #q14 .kc .ui-seg{padding:4px;border-radius:14px;font-size:22px;font-family:var(--fm);font-weight:500}
    #q14 .kc .ui-seg span{padding:5px 14px;border-radius:10px;line-height:1.2}
    #q14 .kc .zero{display:flex;align-items:baseline;gap:10px;padding:2px 16px;border:1px solid var(--ui-line);border-radius:12px;background:var(--ui-panel2)}
    #q14 .kc .zero b{font-family:var(--fd);font-weight:600;font-size:32px;letter-spacing:-.02em}
    #q14 .kc .zero span{font-size:22px;color:var(--ui-muted)}
    #q14 .kc .ui-chip{font-size:24px;padding:5px 18px}
    #q14 .sev{display:inline-flex;gap:6px}
    #q14 .sev i{display:grid;place-items:center;width:32px;height:32px;border-radius:8px;background:var(--ui-ink)}
    #q14 .sev svg{width:20px;height:20px;fill:none;stroke:var(--ui-on-ink);stroke-width:3;stroke-linecap:round;stroke-linejoin:round}
    #q14 .kc .sevl{font-family:var(--fm);font-weight:500;font-size:24px;color:var(--ui-text)}
    #q14 .qfoot{margin-top:30px}
  </style>
  <p class="eyebrow mono sr"><span class="idx">Q14</span>Appendix · Measured</p>
  <h2 class="sr" data-vt="q14">What does the platform measure about itself?</h2>
  <div class="imp ui">
    <ul class="qlist sr">
      <li><span class="ico"><svg><use href="#i-reply"/></svg></span><span class="mono">Answers</span>Claims whose reported side was asked to answer, answered, answered before the deadline; the median hours to the first answer.</li>
      <li><span class="ico"><svg><use href="#i-doc"/></svg></span><span class="mono">Outcomes</span>Closed claims by type and outcome category. Appeals filed, decided, changed or kept.</li>
      <li><span class="ico"><svg><use href="#i-spark"/></svg></span><span class="mono">The AI path</span>Fast-tracked claims confirmed, pulled back or waiting. Non vérifié disputes later verified or pulled back.</li>
      <li><span class="ico"><svg><use href="#i-shield"/></svg></span><span class="mono">Abuse stopped</span>Label words and numbers refused, reused files, edit signs, strikes, look-alike checks, pay-first warnings.</li>
      <li><span class="ico"><svg><use href="#i-scan"/></svg></span><span class="mono">Before buying</span>Store lookups, and orders whose buyer had checked the store first.</li>
    </ul>
    <div class="imp-side">
      <article class="kc b" data-step="1"><p class="mono lab"><svg class="li"><use href="#i-shield"/></svg>Staff · Modération › Impact</p><div class="vz"><div class="ui-seg"><span>30 j</span><span>90 j</span><span>365 j</span><span class="on">Depuis le début</span></div></div><p>Exact counts, over 30, 90 or 365 days, or since the start.</p></article>
      <article class="kc b" data-step="2"><p class="mono lab"><svg class="li"><use href="#i-globe"/></svg>Everyone · /transparency</p><div class="vz"><span class="ui-chip">moins de 5</span><div class="zero"><b>0</b><span>shown</span></div></div><p>No sign-in. A count under 5 reads “moins de 5”; 0 is shown. Cached 10 minutes.</p></article>
      <article class="kc b" data-step="3"><p class="mono lab"><svg class="li"><use href="#i-flag"/></svg>Abuse lab · dev only</p><div class="vz"><span class="sev"><i><svg><use href="#i-check"/></svg></i><i><svg><use href="#i-check"/></svg></i><i><svg><use href="#i-check"/></svg></i><i><svg><use href="#i-check"/></svg></i><i><svg><use href="#i-check"/></svg></i><i><svg><use href="#i-check"/></svg></i><i><svg><use href="#i-check"/></svg></i></span><span class="sevl">7 / 7 stopped</span></div><p>7 attacks through the real services, rolled back after: all 7 stopped. The same scenarios run as 15 tests.</p></article>
    </div>
  </div>
  <p class="qfoot sr">Counts only: never a person, a list or a store ranking. <span>In the demo, every number comes from the demo data.</span></p>
  <button type="button" class="backlink mono" data-go="qa"><svg class="li"><use href="#i-back"/></svg>All questions</button>
  <aside class="notes">The platform measures whether it keeps its promises, with counts only. How often the reported side was asked to answer, how often it answered, and before the deadline, with the median time to the first answer. Outcomes by claim type, and appeals that changed or kept a decision. What happened to the AI's fast-tracks and to the disputes published as Non vérifié. The abuse that the rules stopped: label words and numbers refused, reused files, edit signs, strikes, checks of look-alike pages, and warnings on stores asking to be paid first. And how many orders came from a buyer who checked the store first. Moderators see the exact counts. Everyone sees the public Transparence page without signing in, where any count under five reads "moins de 5", so nobody can be singled out. It never shows a person, a list or a ranking of stores. In the demo these numbers come from the demo data, so they show how it is measured, not real-world impact. And the abuse lab runs seven attacks through the real services, a ring of accounts on one device, a reused receipt, a label word, number probing, injected instructions, a store answering for another, and deleting a claim. All seven are stopped, and the same scenarios run as fifteen tests.</aside>
</section>
`);
