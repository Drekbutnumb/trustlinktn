Deck.slide({
  id: "vision",
  class: "s-vision",
  title: "Limits and the road ahead",
  part: "Epilogue · Behind the story",
  time: 50,
  notes: `What is still missing, honestly. The system is demonstrated on one laptop and is not deployed. The demo runs with no external AI key, so the internal models and the rules do all the analysis. Real SMS and WhatsApp delivery needs credentials. Some platforms forbid automated reading of their pages, which limits linking a listing to its seller. The evidence benchmark uses drawn screenshots: on it, an edit saved without metadata still reaches Revue finale, with weight zero, until a moderator looks. The usability test is written, five tasks and the SUS questionnaire, but it was not run. A CI workflow is set up but had not run on GitHub on the twentieth of October. The production images are defined and validated, but were never built.

The road ahead follows: a pilot with a declared data processing under Organic Law 2004-63 and a moderation team; data agreements with delivery companies; models improved on real moderated claims; real anonymised screenshots to measure and tune the checks; the usability test, run; and the app published once its build is signed.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Epilogue</span>Limits and perspectives</p>
    <h2>What a real launch still needs.</h2>
    <div class="cols-2 lcols fill">
      <article class="card flat lc" data-build="1">
        <p class="k">Limits today</p>
        <ul class="list">
          <li><b>Local only.</b> Demonstrated on one laptop, not deployed.</li>
          <li><b>No external AI key.</b> The internal models and the rules do all the analysis.</li>
          <li><b>Real SMS and WhatsApp</b> need credentials; some platforms forbid automated reading.</li>
          <li><b>Measured on drawn screenshots:</b> an edit saved without metadata still reaches Revue finale, weight 0.</li>
          <li><b>Written, not run:</b> the usability test (5 tasks, SUS). CI set up, not yet run on GitHub.</li>
          <li><b>Production images</b> defined and validated, never built.</li>
        </ul>
      </article>
      <article class="card flat lc next" data-build="2">
        <p class="k">The road ahead</p>
        <ul class="list check">
          <li><b>A pilot</b> with a declared data processing under Law 2004-63 and a moderation team.</li>
          <li><b>Data agreements</b> with delivery companies.</li>
          <li><b>Better models,</b> trained on real moderated claims.</li>
          <li><b>Real anonymised screenshots</b> to measure and tune the evidence checks.</li>
          <li><b>The usability test,</b> run with real people.</li>
          <li><b>Publish the app,</b> once its build is signed.</li>
        </ul>
      </article>
    </div>
  `,
});
