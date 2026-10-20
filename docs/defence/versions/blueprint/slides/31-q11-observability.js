Deck.slide({
  id: "q11",
  class: "s-q s-obs",
  title: "Q11 · Observability",
  part: "Appendix",
  time: 0,
  notes: `Every request gets an id, returned in a header and in every error body. The API writes one JSON line per request with no phone number, nickname or query string, and a test checks it. Redis keeps 24 hours of counts and latency per minute and route.

The worker sends a heartbeat every three seconds, and after thirty seconds the health endpoint reports it. Client crashes are sent without sign-in, with numbers, e-mails and tokens removed, and kept 14 days. Staff see all of it in Modération, Système, Santé.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Q11</span>Appendix · Engineering</p>
    <h2>Observability?</h2>
    <figure class="figure contain fill" data-build="1">
      <img src="../../../report/figures/screens/c2-health.png" data-dark="../../../report/figures/screens/c2-health-dark.png" alt="The health panel of the staff pages: requests per minute, server errors, p95 response time, client errors, the worker heartbeat, queued jobs and the AI engine, as counts and durations only.">
      <figcaption>Modération › Système › Santé: requests per minute, 5xx, p95, client errors, worker heartbeat, queued jobs, AI engine; counts and durations only, refreshed every 10 s</figcaption>
    </figure>
    <div class="cols-2" data-build="2">
      <ul class="qlist tight">
        <li><span class="k">Request id</span><span>X-Request-ID, in every error body; “Référence” on the website's error page.</span></li>
        <li><span class="k">Log line</span><span>One JSON line per request: event, id, method, route template, status, duration, role. A test checks no phone number, nickname or query string.</span></li>
        <li><span class="k">Redis counts</span><span>Kept 24 h in Redis, per minute and route: requests, 5xx, a 16-bucket latency histogram.</span></li>
      </ul>
      <ul class="qlist tight">
        <li><span class="k">Heartbeat</span><span>The worker, every 3 s. After 30 s, GET /health reports it and the moderation overview shows the start command.</span></li>
        <li><span class="k">Crashes</span><span>POST /api/v1/client-errors, no sign-in, 30 per address and hour; numbers, e-mails, tokens and query strings removed; kept 14 days.</span></li>
      </ul>
    </div>
    <button type="button" class="backlink" data-go="qa">All questions</button>
    <p class="foot"><span>report, chapter 2</span></p>
  `,
});
