Deck.config({
  title: "TrustLinkTN · Story deck",
  lang: "en",
  key: "story",
  themes: [
    { name: "dark", label: "Cinema", dark: true },
    { name: "light", label: "Daylight", dark: false },
  ],
  theme: "dark",
  buildBase: 320,
  buildStagger: 260,
  buildDuration: 900,
});

(() => {
  const jump = { q: "qa", d: "demo", a: "act-1" };
  const inField = (t) => !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
  addEventListener("keydown", (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || inField(e.target) || Deck.mode === "export") return;
    const id = jump[e.key.toLowerCase()];
    if (!id) return;
    const i = Deck.slides.findIndex((s) => s.id === id);
    if (i >= 0) { e.preventDefault(); Deck.go(i); }
  });
  Deck.on("ready", () => {
    if (Deck.mode === "deck") console.info(`${Deck.slides.length} slides · theme ${Deck.theme} · Q: questions · D: live demo · H: keys`);
  });
})();
