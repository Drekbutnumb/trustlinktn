Deck.config({
  title: "TrustLinkTN · Editorial",
  lang: "en",
  key: "editorial",
  themes: [
    { name: "paper", label: "Paper", dark: false },
    { name: "ink", label: "Ink", dark: true },
  ],
  theme: "paper",
  buildBase: 260,
  buildStagger: 180,
  buildDuration: 700,
});

(() => {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  const live = Deck.mode === "deck" && !new URLSearchParams(location.search).has("check");
  let raf = 0;
  let active = [];
  let lastIndex = -1;
  const shape = (v, final) => {
    if (/%$/.test(final)) return `${v}%`;
    if (/×$/.test(final)) return `${v}×`;
    if (/,/.test(final)) return v.toLocaleString("en-US");
    return String(v);
  };
  const finish = () => {
    cancelAnimationFrame(raf);
    active.forEach((a) => { a.el.textContent = a.final; });
    active = [];
  };
  Deck.on("slide", ({ el, index }) => {
    if (index === lastIndex) return;
    lastIndex = index;
    finish();
    if (!live || reduce.matches) return;
    const items = [...el.querySelectorAll("[data-count]")];
    if (!items.length) return;
    active = items.map((n) => {
      if (!n.dataset.final) n.dataset.final = n.textContent;
      return { el: n, final: n.dataset.final, to: +n.dataset.count, delay: +(n.dataset.countDelay || 380), dur: +(n.dataset.countDuration || 1200) };
    });
    const t0 = performance.now();
    const tick = (t) => {
      let more = false;
      active.forEach((a) => {
        const p = Math.min(1, Math.max(0, (t - t0 - a.delay) / a.dur));
        const e = 1 - Math.pow(1 - p, 3);
        a.el.textContent = p >= 1 ? a.final : shape(Math.round(a.to * e), a.final);
        if (p < 1) more = true;
      });
      if (more) raf = requestAnimationFrame(tick);
      else active = [];
    };
    raf = requestAnimationFrame(tick);
  });
})();
