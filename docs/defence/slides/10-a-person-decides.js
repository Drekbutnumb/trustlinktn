document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-dev s-mod" data-label="A person decides" data-part="1" data-time="50">
  <div class="pcol">
    <p class="eyebrow mono sr"><span class="idx">10</span>Moderation</p>
    <h2 class="sr">A person decides, on what the evidence shows.</h2>
    <ol class="calls">
      <li class="b" data-step="1"><span class="n mono">1</span><div><h3>The target must be in the evidence</h3><p>Without this tick the API refuses the approval: a wrong number never exposes a stranger.</p></div></li>
      <li class="b" data-step="2"><span class="n mono">2</span><div><h3>Every decision has a reason</h3><p>It cannot be undone here: a change goes through an appeal to another moderator.</p></div></li>
      <li class="b" data-step="3"><span class="n mono">3</span><div><h3>Masks are checked before publishing</h3><p>Solid boxes, no metadata. The original file never changes.</p></div></li>
    </ol>
  </div>
  <figure class="device panel sr b-dim" data-cams="40 40 1100 1520|90 280 1060 250|90 1090 1060 430|40 40 1100 1520" style="--x:900px;--y:136px;--w:700px;--h:846px">
    <figcaption class="bar mono"><span class="lights"><i></i><i></i><i></i></span><span class="url">/moderation · approve a claim</span><span class="tagdemo">staff</span></figcaption>
    <div class="view">
      <div class="cam" style="width:2000px;height:1600px">
        <img class="shot" data-shot="c3-mod-case" alt="A moderator's approval dialog: the box La cible signalée apparaît dans les preuves must be ticked, with an optional type and note, and the reminder that a change goes through an appeal.">
        <svg class="overlay" viewBox="0 0 2000 1600" aria-hidden="true">
          <path class="spot" data-only="1" data-holes="110 302 940 210 24"/>
          <path class="spot" data-only="2" data-holes="110 1114 940 248 24"/>
          <g class="marks" data-step="1"><path data-loop="128 326 730 404 12"/><path data-under="196 642 412" style="--dl:300ms"/></g>
          <g class="marks" data-step="2"><path data-under="178 988 1300"/><path data-loop="806 1406 1054 1494 12" style="--dl:300ms"/></g>
        </svg>
        <b class="pin mono" data-step="1" style="left:1072px;top:330px">1</b>
        <b class="pin mono" data-step="2" style="left:1072px;top:1140px">2</b>
      </div>
      <i class="scan" aria-hidden="true"></i>
    </div>
  </figure>
  <figure class="device inset panel b" data-step="3" data-cams="350 700 580 560" style="--x:1280px;--y:470px;--w:520px;--h:520px">
    <figcaption class="bar mono"><span class="lights"><i></i><i></i><i></i></span><span class="url">Preuves à masquer</span></figcaption>
    <div class="view">
      <div class="cam" style="width:1264px;height:1400px">
        <img class="shot" data-shot="c3-mod-evidence" alt="The masking page: proposed zones on a chat screenshot, a phone number boxed for masking.">
        <svg class="overlay" viewBox="0 0 1264 1400" aria-hidden="true">
          <g class="marks" data-step="3"><path data-loop="560 952 814 992 12" style="--dl:200ms"/><path data-loop="380 1202 598 1232 10" style="--dl:450ms"/></g>
        </svg>
        <b class="pin mono" data-step="3" style="left:880px;top:1012px">3</b>
      </div>
    </div>
  </figure>
  <aside class="notes">A person makes every decision. When a moderator approves a claim, the system asks one question: does the reported target appear in the evidence? Without this tick, the API refuses the approval. This matters, because after approval the reported side sees the original files, so a wrong number must never expose a stranger. Every decision has a written reason, and a change goes through an appeal to another moderator. Before a file goes public, the moderator checks the proposed masks. The published copy has solid boxes and no metadata, and the original never changes.</aside>
</section>
`);
