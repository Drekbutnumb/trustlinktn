Deck.slide({
  id: "scale",
  title: "Evaluation: scale test and abuse lab",
  part: "7 · Evaluation",
  time: 40,
  notes: `The scale test. A generator copies the demonstration world fifty times into its own database: fifteen hundred users, seven hundred stores, sixty thousand orders, twenty thousand claims, fifty thousand posts and fifty thousand comments. The query budget test then calls twenty-five routes twenty-one times each and runs EXPLAIN ANALYZE on their statements: it found sixteen sequential scans over big tables, and four remain after migration 0064 added the indexes. Search went from seven hundred ninety-five to one hundred forty-one milliseconds at the ninety-fifth percentile, and a store owner's deadlines from three hundred seventy-four to twenty-four, because two patterns that ran a query per claim became batched queries.

The abuse lab shows that the defences hold: seven attacks run through the real services with invented accounts, then rolled back, and all seven are stopped. A ring of three accounts on one device counts as one reporter and raises an alert; a reused receipt fails the reuse check; a label word or a number in a post gets a 422; the thirty-first lookup of the day gets a 429; instructions written in a screenshot are repeated nowhere in the brief; another store cannot answer a dispute; and no route deletes a claim.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>§ 7</b>Evaluation · Scale and abuse</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>At 50 times the demo data, indexes and batched reads cut search from 795 to 141&nbsp;ms at p95; the seven attacks of the abuse lab are stopped.</h2>
    <div class="cols-2 fill">
      <div class="stack sm" data-build="1">
        <table class="table" style="font-size:22px">
          <thead><tr><th>Route</th><th class="num">Before (ms)</th><th class="num">After (ms)</th></tr></thead>
          <tbody>
            <tr><th>Search: all results / posts only</th><td class="num">795 / 806</td><td class="num"><b>141 / 118</b></td></tr>
            <tr><th>Deadlines of a store owner (/me/deadlines)</th><td class="num">374</td><td class="num"><b>24</b></td></tr>
            <tr><th>À vous (/me/todo): store owner / buyer</th><td class="num">96 / 47</td><td class="num"><b>34 / 24</b></td></tr>
            <tr><th>Public store page: signed out / buyer</th><td class="num">115 / 126</td><td class="num"><b>80 / 85</b></td></tr>
            <tr><th>Orders board of a store / community feed of one subject</th><td class="num">42 / 390</td><td class="num"><b>36 / 365</b></td></tr>
          </tbody>
        </table>
        <p class="tcap"><b>Table 5</b> · Response time at the 95th percentile, 21 runs, at 50 times the demonstration data: 1,500 users, 700 stores, 60,000 orders, 20,000 claims, 50,000 posts, 50,000 comments. EXPLAIN on 25 routes: 16 sequential scans of big tables, 4 after migration 0064; a store owner's deadlines went from 78 to 12 statements, “À vous” from 91 to 25. <span class="r">Report, Table 2.5</span></p>
      </div>
      <div class="stack sm" data-build="2">
        <table class="table" style="font-size:21px">
          <thead><tr><th>Attack, through the real services</th><th>Defence that stopped it</th></tr></thead>
          <tbody>
            <tr><th>Three new accounts on one device file on one store</th><td>One independence group; a <span class="code">sybil_filing</span> alert</td></tr>
            <tr><th>The same receipt in two claims</th><td><span class="code">evidence_not_reused</span> fails</td></tr>
            <tr><th>A label word or a number in a post</th><td>422, with “file a claim” instead</td></tr>
            <tr><th>The 31st phone lookup of a day</th><td>429, with the waiting time</td></tr>
            <tr><th>Instructions written inside a screenshot</th><td>Repeated nowhere in the moderator's brief</td></tr>
            <tr><th>Another store answering a dispute</th><td>404</td></tr>
            <tr><th>Deleting a claim</th><td>No route exists; the triggers refuse it</td></tr>
          </tbody>
        </table>
        <p class="tcap"><b>Table 6</b> · The abuse lab (/lab, demo tools only): 7 attacks run and rolled back, all 7 stopped; the same scenarios run as 15 tests. <span class="r">Report, §4.1 Abuse Lab</span></p>
      </div>
    </div>
    <footer class="foot"><span class="cite">[33] pg_trgm · [31] PostgreSQL 18 · [36] Docker</span><span class="ref">Report, §2.5.3 Delivery, Scale and Observability</span></footer>
  `,
});
