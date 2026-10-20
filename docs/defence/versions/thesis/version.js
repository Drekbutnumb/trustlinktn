Deck.config({
  title: "TrustLinkTN · Thesis defence",
  lang: "en",
  key: "thesis",
  themes: [
    { name: "paper", label: "Paper", dark: false },
    { name: "ink", label: "Ink", dark: true },
  ],
  theme: "paper",
  buildBase: 200,
  buildStagger: 150,
  buildDuration: 520,
});

Deck.on("ready", () => {
  const els = Deck.elements;
  els.forEach((el, i) => {
    const n = el.querySelector(".head .num");
    if (n) n.textContent = `${i + 1} / ${els.length}`;
    const m = /^([1-9])\b/.exec(Deck.slides[i].part || "");
    const head = el.querySelector(".head");
    if (m && head && !head.querySelector(".secs")) {
      const cur = +m[1];
      const nav = document.createElement("nav");
      nav.className = "secs";
      nav.setAttribute("aria-hidden", "true");
      for (let k = 1; k <= 9; k++) {
        const tick = document.createElement("i");
        if (k < cur) tick.className = "done";
        else if (k === cur) tick.className = "on";
        nav.appendChild(tick);
      }
      head.insertBefore(nav, head.querySelector(".run"));
    }
  });
  if (Deck.mode === "deck") {
    const main = Deck.slides.reduce((a, s) => a + (s.time || 0), 0);
    console.info(`${els.length} slides · ${Math.round(main / 60)} min of timed slides · theme ${Deck.theme} · H for the keys`);
  }
});
