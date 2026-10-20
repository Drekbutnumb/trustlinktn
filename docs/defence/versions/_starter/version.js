Deck.config({
  title: "TrustLinkTN · Starter deck",
  lang: "en",
  key: "starter",
  themes: ["dark", "light"],
  theme: "dark",
});

Deck.on("ready", () => {
  if (Deck.mode === "deck") console.info(`${Deck.slides.length} slides · theme ${Deck.theme} · press H for the keys`);
});
