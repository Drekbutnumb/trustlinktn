Deck.slide({
  id: "problem",
  class: "s-problem",
  title: "The problem in one question",
  part: "Act I · The deposit",
  time: 55,
  notes: `So the problem is one question: how can each side get a reliable record of the other, built from the evidence people already hold, open to an answer, and without judging anyone?

It raises three technical questions. First, read: the evidence is written in Derja, often in Arabizi, in French or in Arabic script, and it must be read without letting an AI decide. Second, score: coordinated reports from linked accounts must not push a score up; here five reports, three of them from linked accounts, count as three groups. Third, protect: phone numbers must be matched without being readable, so they are stored as a keyed hash and an encrypted copy, never in clear.`,
  html: String.raw`
    <p class="eyebrow"><span class="idx">Act I</span>The problem</p>
    <h2>How can each side get a <em>reliable record</em> of the other, built from the evidence people already hold, open to an answer, and without judging anyone?</h2>
    <div class="cols-3 qs fill">
      <article class="card qc" data-build="1">
        <p class="k"><b>Q1</b>Read</p>
        <p class="ex"><i>flouss</i><i>flws</i><i>9bal</i><span class="arr">→</span><i class="out">flous</i><i class="out">qbal</i></p>
        <p>Read evidence written in Derja, Arabizi and French, <b>without letting an AI decide.</b></p>
      </article>
      <article class="card qc" data-build="2">
        <p class="k"><b>Q2</b>Score</p>
        <p class="ex"><i>5 reports</i><i>3 linked</i><span class="arr">→</span><i class="out">3 groups</i></p>
        <p>A score that coordinated reports from linked accounts <b>cannot push up.</b></p>
      </article>
      <article class="card qc" data-build="3">
        <p class="k"><b>Q3</b>Protect</p>
        <p class="ex"><i>+216 ••••••••</i><span class="arr">→</span><i class="out">hmac</i><i class="out">aes k2</i><i class="out">••456</i></p>
        <p>Phone numbers that can be matched <b>without being readable.</b></p>
      </article>
    </div>
  `,
});
