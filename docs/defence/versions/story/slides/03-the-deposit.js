Deck.slide({
  id: "deposit",
  class: "s-scene s-chat",
  title: "A dress, a chat, a deposit",
  part: "Act I · The deposit",
  time: 50,
  notes: `This is the moment the whole project starts from. Amira asks whether the dress exists in her size. The page answers yes, and asks for 30 dinars in advance through D17, a mobile payment app, before it ships. The chat is invented, like every person and store in this talk.

What does she hold? A page name, which can change tomorrow or be sold. A chat number, which is often not the number on the parcel label. And no record at all of what happened to the buyers before her. If she pays and the parcel never comes, her only tool is a warning post in a group, with no proof checked and no answer from the store.

That is how social commerce works here: the shop window is a Facebook page, an Instagram account, a TikTok live or a Tayara listing; the order happens in a private chat; a courier collects the cash at the door.`,
  html: String.raw`
    <header class="sc-head">
      <div>
        <p class="eyebrow"><span class="idx">Act I</span>The deposit<span class="chip">Amira</span></p>
        <h2>A dress, a chat, and a deposit to pay first.</h2>
        <p class="vo" data-build="4">Nothing here tells her what happened to the buyers before her.</p>
      </div>
      <ul class="list" data-build="4">
        <li><b>A page name</b> that can change or be sold tomorrow.</li>
        <li><b>A chat number</b> that is not the number on the parcel label.</li>
        <li><b>No record</b> of the other buyers, and no answer from the store.</li>
      </ul>
    </header>
    <div class="sc-stage">
      <div class="chat" aria-label="An invented Instagram chat: Amira asks for the dress in M, the page asks for a 30 DT deposit by D17 before shipping.">
        <div class="head"><span class="av" aria-hidden="true"></span><div><b>Instagram · a page found yesterday</b><span>invented chat · demo data</span></div></div>
        <p class="bubble me" data-build="1">Bonjour, la robe existe en taille M ?</p>
        <p class="bubble them" data-build="2">Oui. Pour réserver, <b>payez d'avance 30 DT par D17</b>, on envoie ensuite.</p>
        <p class="time" data-build="2">15:55</p>
        <p class="field" data-build="3"><span>Écrire un message…</span><span class="kbd">D17 ?</span></p>
      </div>
      <div class="side">
        <div class="stat" data-build="3"><span class="num">4</span><span class="lab">shop windows: Facebook, Instagram, TikTok, Tayara</span></div>
        <div class="stat" data-build="3"><span class="num">1</span><span class="lab">private chat, then cash at the door</span></div>
        <div class="stat" data-build="3"><span class="num">0</span><span class="lab">shared, checked history on either side</span></div>
      </div>
    </div>
  `,
});
