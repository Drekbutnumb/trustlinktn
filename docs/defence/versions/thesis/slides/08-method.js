Deck.slide({
  id: "method",
  title: "Method: Scrum, six sprints over 22 weeks",
  part: "4 · Method",
  time: 45,
  notes: `Section four, the method. I compared the waterfall model with the agile approaches and chose Scrum, for three reasons: the product had to be shown regularly to the people who decide on it, the backlog changed during the project, and strict rules on privacy and fairness need a shared Definition of Done.

Six sprints over twenty-two weeks, one module per sprint, each a vertical slice from the database to the screen. The product backlog holds seventy-one user stories ordered with MoSCoW. A story was done only when its migration upgraded and downgraded, the tests passed with a real exit code of zero, a guarantee test covered each hard rule it touched, the screen worked in both themes and in Arabic, and the demo data showed it. Two practices of Extreme Programming were kept: tests in the same change as the service, and the full suites run when a sprint's work was joined.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>§ 4</b>Method: Scrum and the six sprints</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>Scrum: six sprints over 22 weeks, one module per sprint, and a Definition of Done in five parts.</h2>
    <div class="fill stack">
      <figure class="fig uml" style="flex:0 0 330px" data-build="1">
        <div class="img"><img src="../../../report/uml/out/c2-gantt.png" alt="Gantt chart of the six sprints over 22 weeks: Sprint 1 weeks 1 to 4, accounts, identity and store verification; Sprint 2 weeks 5 to 8, claims, evidence and moderation; Sprint 3 weeks 9 to 11, public disputes, verification and trust levels; Sprint 4 weeks 12 to 14, AI assistance; Sprint 5 weeks 15 to 18, Marché, orders and messages; Sprint 6 weeks 19 to 22, communities, phone application and onboarding."></div>
        <figcaption><b>Fig. 2</b> · Planning of the six sprints over 22 weeks, one column per week. <span class="r">Report, Fig. 2.3</span></figcaption>
      </figure>
      <div class="cols-3 stretch">
        <article class="card tint" data-build="2"><p class="lab">Product backlog</p><p><b>71 user stories</b>, MoSCoW: 32 Must, 30 Should, 9 Could. “Won't”: online payment or escrow, carrier tracking.</p><p class="small muted">Report, Table 2.2</p></article>
        <article class="card tint" data-build="3"><p class="lab">Every sprint</p><p>Open questions settled → contract written (migration, models, endpoints) → services with their tests → thin routes → screens compared with their drawings.</p></article>
        <article class="card tint" data-build="4"><p class="lab">Definition of Done</p><ul class="facts tight"><li>Migration upgrades and downgrades.</li><li>Tests exit with code 0; one guarantee test per hard rule.</li><li>Both themes, reduced motion, Arabic right to left.</li><li>The demo data shows it.</li></ul></article>
      </div>
    </div>
    <footer class="foot"><span class="cite">[8] Royce · [9] Agile Manifesto · [10] Scrum Guide 2020 · [12] [13] Extreme Programming · [21] MoSCoW</span><span class="ref">Report, §1.6, §2.3, Fig. 1.3</span></footer>
  `,
});
