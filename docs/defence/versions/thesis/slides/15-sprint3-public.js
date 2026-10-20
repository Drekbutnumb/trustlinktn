Deck.slide({
  id: "sprint3public",
  title: "Sprint 3: public disputes and their three states",
  part: "6 · Contributions",
  time: 45,
  notes: `Sprint three turns the reviewed facts into trust reports. A dispute against a store or a delivery company becomes a public thread with a case number; the reporter is shown as "Acheteur", phone numbers, addresses and the parties' names are masked by rules, and files appear only as copies whose masking a moderator confirmed. Claims about people, buyers, agents and numbers stay private.

The public state describes the evidence, never the person. When every required automatic check passes, the claim is published as "Non vérifié"; when the stricter fast-track conditions also hold, as "Revue finale"; both open the thread for replies but weigh nothing. Only "Vérifié par un modérateur", after the moderator ticked that the target appears in the evidence, counts in the score. "Retirer" makes a dispute private again, with a written reason sent to both sides. Here is a real page of the demo, with the invented store Mode Sfax, read without an account.`,
  html: String.raw`
    <header class="head"><span class="sec"><b>§ 6</b>Contributions · Sprint 3</span><span class="run">TrustLinkTN · Thesis defence · <span class="num"></span></span></header>
    <h2>Disputes against stores are public threads that show facts; the people in them stay private.</h2>
    <div class="cols-3-2 fill">
      <figure class="fig cover" data-build="1">
        <div class="img"><img src="../../../report/figures/screens/c4-public-dispute.png" data-dark="../../../report/figures/screens/c4-public-dispute-dark.png" alt="A public dispute against the demo store Mode Sfax, read without an account: the band Vérifié par un modérateur with the date of the decision, the case TL-2026-0626, the buyer shown as Acheteur with the name, the courier's number and the address as dark bars, two masked proofs, and the store's reply in turn 1."></div>
        <figcaption><b>Fig. 9</b> · A public dispute of the demo (invented store Mode Sfax): the state band, “Acheteur”, masked words and masked copies. <span class="r">Report, Fig. 4.6</span></figcaption>
      </figure>
      <div class="stack">
        <dl class="kv" data-build="2">
          <div><dt>Non vérifié</dt><dd>The required automatic checks passed. Public, <b>weight 0</b>, open for replies.</dd></div>
          <div><dt>Revue finale</dt><dd>The fast-track conditions also hold. Public, <b>weight 0</b>, until a moderator's final review.</dd></div>
          <div><dt>Vérifié par un modérateur</dt><dd>A moderator confirmed that the store appears in the evidence. <b>Counts in the score and the tier.</b></dd></div>
          <div><dt>Retirer</dt><dd>Back to private, with a written reason sent to both sides; the history is kept.</dd></div>
        </dl>
        <p class="note" style="font-size:22px" data-build="3">People, buyers, delivery agents, phone numbers and a store's claims about a buyer are <b>never public</b>: lookup only, never listed or ranked.</p>
      </div>
    </div>
    <footer class="foot"><span class="cite">One service, public_disputes.py, builds everything a non-party may read · [3] Law 2004-63</span><span class="ref">Report, §4.1, Fig. 4.5 (state diagram), Fig. 4.6</span></footer>
  `,
});
