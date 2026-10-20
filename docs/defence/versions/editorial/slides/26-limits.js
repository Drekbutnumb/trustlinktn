Deck.slide({
  id: "limits",
  class: "s-limits",
  title: "Limits and next steps",
  part: "Results",
  time: 45,
  notes: `The project has limits, and I prefer to name them. It is demonstrated on one laptop and not deployed. The demo runs without external AI keys, so the internal models and the rules do all the analysis. Real SMS and WhatsApp delivery needs credentials. Some platforms forbid automated reading of their pages, which limits linking a listing to its seller. The evidence benchmark uses drawn screenshots: on it, an edit saved without metadata still reaches Revue finale, with weight zero, until a moderator looks. The usability test is written but was not run. The CI workflow is set up but had not run on GitHub on the twentieth of October, and the production images are defined and validated but were never built.

The next steps follow: a pilot with a declared data processing under Law 2004-63 and a moderation team, data agreements with delivery companies, models improved on real moderated claims, real anonymised screenshots to tune the checks, the usability test with five tasks and the SUS, and publishing the app once its build is signed.`,
  html: String.raw`
    <header class="mast"><span><b class="n">26</b>Limits and perspectives</span><span class="brand">TrustLink<b>TN</b></span></header>
    <h2 class="head">What a real launch <em>still needs</em>.</h2>
    <div class="two fill">
      <div data-build="1">
        <h3>Limits today</h3>
        <ul>
          <li><b>Local only.</b> Demonstrated on one laptop, not deployed.</li>
          <li><b>No external AI key.</b> Internal models and rules analyse.</li>
          <li><b>Real messaging</b> needs credentials. Some platforms forbid reading.</li>
          <li><b>Drawn screenshots:</b> edits saved without metadata reach Revue finale.</li>
          <li><b>Not run:</b> usability test, CI. Production images never built.</li>
        </ul>
      </div>
      <div data-build="2">
        <h3 class="red">Next steps</h3>
        <ul>
          <li><b>A pilot</b> declared under Law 2004-63, with moderators.</li>
          <li><b>Data agreements</b> with delivery companies.</li>
          <li><b>Better models,</b> trained on real moderated claims.</li>
          <li><b>Real anonymised screenshots</b> to tune the checks.</li>
          <li><b>Usability test</b> (5 tasks, SUS), then publish the app.</li>
        </ul>
      </div>
    </div>
    <p class="src"><span>Source: report, Conclusion; docs/improvements.md; docs/open-questions.md</span><span>Honest limits stay honest</span></p>
  `,
});
