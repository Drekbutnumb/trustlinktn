document.currentScript.insertAdjacentHTML("beforebegin", String.raw`
<section class="slide s-limits" data-label="Limits and next steps" data-part="4" data-time="45">
  <p class="eyebrow mono sr"><span class="idx">23</span>Limits and perspectives</p>
  <h2 class="sr">What a real launch still needs.</h2>
  <div class="lcols">
    <article class="lc b" data-step="1">
      <p class="mono lab"><svg class="li"><use href="#i-warn"/></svg>Limits today</p>
      <ul>
        <li class="rv" style="--i:0"><b>Local only.</b> Demonstrated on one laptop, not deployed.</li>
        <li class="rv" style="--i:1"><b>No external AI key.</b> The internal models and the rules do all the analysis.</li>
        <li class="rv" style="--i:2"><b>Real SMS and WhatsApp</b> need credentials.</li>
        <li class="rv" style="--i:3"><b>Some platforms forbid automated reading,</b> which limits linking a listing to its seller.</li>
        <li class="rv" style="--i:4"><b>Carrier tracking</b> was left out.</li>
        <li class="rv" style="--i:5"><b>Measured on drawn screenshots:</b> an edit saved without metadata still reaches Revue finale.</li>
      </ul>
    </article>
    <article class="lc next b" data-step="2">
      <p class="mono lab"><svg class="li"><use href="#i-flag"/></svg>Next steps</p>
      <ul>
        <li class="rv" style="--i:0"><b>A pilot</b> with a declared data processing under Law 2004-63 and a moderation team.</li>
        <li class="rv" style="--i:1"><b>Data agreements</b> with delivery companies.</li>
        <li class="rv" style="--i:2"><b>Better models,</b> trained on real moderated claims.</li>
        <li class="rv" style="--i:3"><b>Real anonymised screenshots</b> to measure and tune the evidence checks.</li>
        <li class="rv" style="--i:4"><b>The usability test,</b> written (5 tasks, SUS), not yet run.</li>
        <li class="rv" style="--i:5"><b>Publish the app,</b> once its build is signed.</li>
      </ul>
    </article>
  </div>
  <aside class="notes">The project has limits. It is demonstrated locally and is not deployed. The demo runs without external AI keys, so the internal models and the rules do all the analysis. Real SMS and WhatsApp delivery needs credentials, carrier tracking was left out, and some platforms forbid automated reading of their pages. And the evidence benchmark uses drawn screenshots: on it, an edit saved without any metadata still reaches Revue finale, with weight zero, until a moderator looks. The next steps follow: a pilot with a declared data processing under Law 2004-63 and a moderation team, data agreements with delivery companies, models improved on real moderated claims, real anonymised screenshots to measure and tune the checks, the usability test that is written but not yet run, and publishing the app once its build is signed.</aside>
</section>
`);
