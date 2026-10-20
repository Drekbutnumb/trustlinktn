Deck.slide({
  id: "limits",
  class: "s-limits",
  title: "Honest limits",
  part: "Quality",
  time: 60,
  notes: `The project has limits, and I prefer to name them. It is demonstrated on one laptop and is not deployed. The CI workflow is set up but had not run on GitHub on the twentieth of October. The production images are defined and validated, but were never built. The evidence benchmark uses drawn screenshots, not real ones: the rules behave as designed on clean input, and the sign inside the picture saw none of the twenty-seven edits at the default factor, so the fast-track precision on that set is thirty-three percent. Revue finale weighs zero, so a moderator catches those cases.

RapidOCR reads no Arabic script; a configured vision model does, and PaddleOCR is connected as an option. The usability test is written, five tasks and the SUS questionnaire, but was not run. The client IP fix is deferred: per-IP rate limits can be bypassed with one header, which matters for a launch, not for the local demo. The demo runs with no external AI key, real SMS and WhatsApp need credentials, and carrier tracking was left out.

The next steps follow from these limits.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">17</span>Limits</p>
    <h2>What is true today, and what a launch still needs.</h2>
    <div class="cols-2 stretch fill">
      <article class="card" data-build="1">
        <p class="spec"><b>Limits today</b></p>
        <ul class="list">
          <li><b>Not deployed:</b> one laptop, a local demo.</li>
          <li><b>CI:</b> set up, had not run on GitHub on 20 Oct 2026.</li>
          <li><b>Production images:</b> defined and validated, never built.</li>
          <li><b>Benchmark on drawn screenshots:</b> fast-track precision 33%; the in-picture sign saw 0 of 27 edits at factor 2.5.</li>
          <li><b>RapidOCR reads no Arabic script;</b> a vision model needs a key.</li>
          <li><b>Usability test:</b> written (5 tasks, SUS), not run.</li>
          <li><b>Client IP (item 5):</b> deferred; per-IP limits can be bypassed with one header.</li>
          <li><b>No external AI key,</b> no real SMS or WhatsApp credentials, no carrier tracking.</li>
        </ul>
      </article>
      <article class="card next" data-build="2">
        <p class="spec"><b>Next steps</b></p>
        <ul class="list check">
          <li>A pilot with a declared data processing under Organic Law 2004-63 and a moderation team.</li>
          <li>Run the CI on GitHub; build the production images; fix the client IP.</li>
          <li>Real anonymised screenshots to measure and tune the checks, and the OCR.</li>
          <li>Models retrained on real moderated claims.</li>
          <li>The usability test, with five to eight people.</li>
          <li>Data agreements with delivery companies; publish the app once its build is signed.</li>
        </ul>
      </article>
    </div>
  `,
});
