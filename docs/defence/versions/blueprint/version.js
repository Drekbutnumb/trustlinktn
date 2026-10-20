Deck.config({
  title: "TrustLinkTN · Engineering blueprint",
  lang: "en",
  key: "blueprint",
  themes: [
    { name: "navy", label: "Navy", dark: true },
    { name: "paper", label: "Drafting paper", dark: false },
  ],
  theme: "navy",
  parts: ["Opening", "Problem", "Architecture", "The claim pipeline", "Guarantees", "Quality", "Demo", "Appendix"],
  buildBase: 260,
  buildStagger: 210,
  buildDuration: 700,
});

Deck.on("ready", () => {
  const els = Deck.elements;
  const total = els.length;
  els.forEach((el, i) => {
    el.dataset.sheet = `SHEET ${String(i + 1).padStart(2, "0")} / ${total}`;
  });
  if (Deck.mode === "deck") console.info(`${total} sheets · theme ${Deck.theme} · press H for the keys`);
});
