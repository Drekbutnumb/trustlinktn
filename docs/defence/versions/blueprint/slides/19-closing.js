Deck.slide({
  id: "end",
  class: "s-end",
  title: "Thank you",
  part: "Demo",
  time: 20,
  notes: `Thank you for your attention. I am happy to answer your questions.

I prepared twelve short answers in the appendix: how fake or coordinated claims are stopped, why stores would join, the law, a wrong claim, AI errors, the stack, the benchmark, what the platform measures, the phone without network, observability and business ideas. I can also reopen the live system to show any detail.`,
  html: String.raw`
    <div class="endwrap cols-3-2 fill">
      <div class="stack">
        <p class="eyebrow" data-build="1">TrustLinkTN · Ghazi Slema · Esprit School of Business</p>
        <h2 class="thanks" data-build="1">Thank you.</h2>
        <p class="lead" data-build="2">Questions are welcome. Twelve prepared answers follow.</p>
        <div class="btns" data-build="3">
          <button type="button" class="lb" data-go="qa">Prepared answers<span class="u">appendix</span></button>
          <button type="button" class="lb" data-go="demo">Back to the live demo<span class="u">slide 18</span></button>
        </div>
      </div>
      <figure class="bp center tiers">
        <svg viewBox="0 0 640 470" width="640" height="470" role="img" aria-label="The five tiers of the system, lit one after the other: presentation, application, processing, data and external services.">
          <g data-build="1"><rect class="box red" x="20" y="20" width="520" height="66"/><text class="lab" x="40" y="47">01 · Presentation</text><text class="s" x="40" y="73">Next.js website · Expo Android app</text></g>
          <g data-build="2"><rect class="box red" x="20" y="104" width="520" height="66"/><text class="lab" x="40" y="131">02 · Application</text><text class="s" x="40" y="157">FastAPI · /api/v1 · 542 operations</text></g>
          <g data-build="3"><rect class="box red" x="20" y="188" width="520" height="66"/><text class="lab" x="40" y="215">03 · Processing</text><text class="s" x="40" y="241">arq worker fed by a transactional outbox</text></g>
          <g data-build="4"><rect class="box red" x="20" y="272" width="520" height="66"/><text class="lab" x="40" y="299">04 · Data</text><text class="s" x="40" y="325">PostgreSQL 18 + pgvector · Redis · S3</text></g>
          <g data-build="5"><rect class="box red dim" x="20" y="356" width="520" height="66"/><text class="lab" x="40" y="383">05 · External, behind interfaces</text><text class="s" x="40" y="409">AI providers · messaging · store pages</text></g>
          <g data-build="5">
            <path class="dimline" d="M580 20 V422 M572 20 H588 M572 422 H588"/>
            <path class="wire thin" d="M20 448 H540"/>
            <text class="lab" x="20" y="464">five tiers · one laptop · one API</text>
          </g>
        </svg>
      </figure>
    </div>
  `,
});
