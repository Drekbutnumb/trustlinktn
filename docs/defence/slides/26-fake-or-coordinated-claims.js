document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-q" id="q1" data-label="Fake or coordinated claims" data-part="5" data-time="0" data-appendix>
  <style>
    #q1 .funnel{gap:9px;margin-top:30px}
    #q1 .funnel li{grid-template-columns:48px 52px 376px 1fr;gap:16px;height:78px;padding:0 22px;border-radius:16px;transition:opacity .6s var(--ease),transform 1s var(--ease),border-color .6s var(--ease),background-color .6s var(--ease)}
    #q1 .funnel li span.num{font-size:22px;color:var(--faint);transition:color .4s}
    #q1 .funnel li.now span.num{color:var(--red-text)}
    #q1 .funnel li.now{border-color:var(--red-line)}
    #q1 .funnel li .ico{width:52px;height:52px;border-radius:14px}
    #q1 .funnel li .ico svg{width:28px;height:28px}
    #q1 .funnel li b{font-size:28px;white-space:nowrap}
    #q1 .funnel li em{display:flex;align-items:center;gap:10px;font-size:25px;line-height:1.25;color:var(--muted);white-space:nowrap;overflow:visible;text-overflow:clip}
    #q1 .funnel li.hot em{color:var(--soft)}
    #q1 .funnel li em span{font-size:inherit;color:inherit}
    #q1 .funnel li .ui-chip{font-size:22px;padding:3px 12px;color:var(--ui-text)}
    #q1 .grp{display:flex;align-items:center;gap:8px}
    #q1 .funnel li .eq{margin-left:6px;font-family:var(--fm);font-weight:500;font-size:28px;color:var(--red-text);letter-spacing:0}
    #q1 .strikes{display:inline-flex;gap:10px;margin-left:4px}
    #q1 .strikes i{width:20px;height:20px;border-radius:50%;border:2px solid var(--red);background:var(--red)}
    
  </style>
  <p class="eyebrow mono sr"><span class="idx">Q1</span>Appendix · Abuse</p>
  <h2 class="sr" data-vt="q1">What stops fake or coordinated claims?</h2>
  <ol class="funnel ui">
    <li class="b" data-step="1" style="--w:100%"><span class="mono num">01</span><span class="ico"><svg><use href="#i-photo"/></svg></span><b>A photo is mandatory</b><em>No claim without a photo or a screenshot.<span class="ui-chip mono">claim_min_photos</span></em></li>
    <li class="b" data-step="2" style="--w:96%"><span class="mono num">02</span><span class="ico"><svg><use href="#i-scan"/></svg></span><b>Proof checks</b><em>Target and amount read in the files; no file reused.</em></li>
    <li class="b" data-step="3" style="--w:92%"><span class="mono num">03</span><span class="ico"><svg><use href="#i-check"/></svg></span><b>The target in the evidence</b><em>A moderator ticks it, or the approval is refused.<span class="ui-chip mono">422 · confirm_target</span></em></li>
    <li class="b" data-step="4" style="--w:88%"><span class="mono num">04</span><span class="ico"><svg><use href="#i-users"/></svg></span><b>Independence groups</b><em><span class="grp"><span class="ui-chip">identity group</span><span class="ui-chip">device</span><span class="ui-chip">file</span><span class="ui-chip">near-copy photo</span><span class="ui-chip">network address</span></span><span class="eq">= 1</span></em></li>
    <li class="b" data-step="5" style="--w:84%"><span class="mono num">05</span><span class="ico"><svg><use href="#i-shield"/></svg></span><b>Reporter credibility</b><em>Starts at 0.5; manipulated evidence costs 0.5 and a strike.</em></li>
    <li class="b" data-step="6" style="--w:80%"><span class="mono num">06</span><span class="ico"><svg><use href="#i-flag"/></svg></span><b>Sanctions</b><em>Three strikes suspend filing for 90 days.<span class="strikes" aria-hidden="true"><i></i><i></i><i></i></span></em></li>
    <li class="b hot" data-step="7" style="--w:76%"><span class="mono num">07</span><span class="ico"><svg><use href="#i-shield"/></svg></span><b>A moderator decides</b><em>The watcher alerts on spikes and new accounts filing together.</em></li>
  </ol>
  <button type="button" class="backlink mono" data-go="qa"><svg class="li"><use href="#i-back"/></svg>All questions</button>
  <aside class="notes">Several layers work together. A claim needs a photo. Automatic checks look for the target and the amount in the files and flag reused files: the same SHA-256, or a near-identical picture whose numbers agree. The moderator must confirm that the target appears in the evidence. Reporters linked by an identity group, a device, an evidence file, a near-identical photo or one network address form one independence group, so coordinated reports count once. Each reporter has a credibility score, and manipulated evidence costs a strike; three strikes suspend filing for ninety days. Every hour the watcher looks for claim spikes and new accounts filing on one target; while its alert is open, the top tier is not proposed. The abuse lab runs seven such attacks through the real services, and all seven are stopped.</aside>
</section>
`);
