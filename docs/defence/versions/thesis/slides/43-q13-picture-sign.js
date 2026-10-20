Deck.slide({
  id: "q13",
  title: "Q13 · The sign inside the picture",
  part: "Appendix",
  time: 0,
  notes: `The check "screenshot_signs" looks for three signs in each processed image: a status-bar clock earlier than the latest message read below it, a text line whose error level exceeds 2.5 times the median of its file, as a pasted area often does, and, for chats and call logs, a size of no phone screen. These are signs, never proofs, because WhatsApp recompresses images, so the check is neither required nor blocking and never public.

On the benchmark, the sign saw none of the twenty-seven edits at the default factor of 2.5. On the nine edits of a forwarded receipt, the repainted line is the most compressed-looking line of its file, a factor of about 1.95: at 2.0 six of nine are seen, at 1.8 all nine, with no false alarm on the forty-five cases without an edit. The eighteen edits saved again at their own quality leave nothing the error level can see, at any factor. I kept 2.5: a factor tuned on the set that measures it would prove nothing, and drawn screenshots are cleaner than real ones. Lowering it waits for real anonymised screenshots.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>Q13</b>Appendix · Measured</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>The sign inside the picture: measured at four factors, kept at 2.5 on purpose.</h2>
    <div class="cols-2 fill">
      <div class="stack sm" data-build="1">
        <table class="table dense" style="font-size:20px">
          <thead><tr><th>Factor</th><th class="num">Editor in the EXIF</th><th class="num">No metadata</th><th class="num">After a WhatsApp forward</th><th class="num">False alarms (45 clean)</th></tr></thead>
          <tbody>
            <tr><th class="nw">2.5 (today)</th><td class="num">0/9</td><td class="num">0/9</td><td class="num">0/9</td><td class="num">0/45</td></tr>
            <tr><th>2.0</th><td class="num">0/9</td><td class="num">0/9</td><td class="num">6/9</td><td class="num">0/45</td></tr>
            <tr><th>1.8</th><td class="num">0/9</td><td class="num">0/9</td><td class="num"><b>9/9</b></td><td class="num">0/45</td></tr>
            <tr><th>1.5</th><td class="num">0/9</td><td class="num">0/9</td><td class="num">9/9</td><td class="num">0/45</td></tr>
          </tbody>
        </table>
        <p class="tcap"><b>Table 7</b> · The sign “line compressed differently” on the same error levels, the rule run again at another factor; nothing saved. <span class="r">docs/ai-benchmark.md</span></p>
        <table class="table dense" style="font-size:20px">
          <thead><tr><th>Fast-track settings</th><th class="num">Genuine fast-tracked</th><th class="num">Forged fast-tracked</th></tr></thead>
          <tbody>
            <tr><th>Today's settings</th><td class="num">9</td><td class="num"><b>18</b></td></tr>
            <tr><th>No blocking checks (before the benchmark)</th><td class="num">9</td><td class="num">36</td></tr>
            <tr><th>Threshold 0.95, no blocking checks</th><td class="num">9</td><td class="num">18</td></tr>
          </tbody>
        </table>
        <p class="tcap"><b>Table 8</b> · The same 72 cases under other fast-track settings. <span class="r">docs/ai-benchmark.md</span></p>
      </div>
      <dl class="kv" data-build="2">
        <div><dt>Three signs</dt><dd>A status-bar clock earlier than the messages; a line whose error level exceeds 2.5× the median of its file; a size of no phone screen (chats and call logs).</dd></div>
        <div><dt>Never a proof</dt><dd>WhatsApp recompresses images: the check is neither required nor blocking, never public; the error-level map is a staff-only file in Modération › Preuves › Signes.</dd></div>
        <div><dt>Why 2.5 stays</dt><dd>A factor tuned on the set that measures it proves nothing; drawn screenshots are cleaner than real ones. Lowering to 1.8 waits for real anonymised screenshots.</dd></div>
        <div><dt>Seen by a person</dt><dd>The seeded forged D17 receipt, with a clock sign and a line sign, still reached Revue finale at 0.93, where the moderator sees both signs.</dd></div>
      </dl>
    </div>
    <footer class="foot"><span class="cite">[77] Krawetz, A Picture's Worth (error level analysis) · Report, §4.2 Evidence Checks and Publication</span><span class="back" data-go="qa">All questions</span></footer>
  `,
});
