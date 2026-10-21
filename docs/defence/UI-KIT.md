# UI-KIT — the interface kit of the main defence deck

The kit lets a slide show a faithful replica of the product (website and Android app) instead of a screenshot. It lives in two places:

- `deck.css`, the block that starts at `.ui{` and ends right before `@media print`, plus the `--ui-*` tokens appended to the two theme blocks and one `@font-face` for IBM Plex Sans Arabic 600;
- `ui.js`, loaded by `index.html` right after `<div class="bg">` and before the first slide: it defines `window.TLUI`.

Everything mirrors `frontend/src/styles/tokens.css` in both themes (`--ui-bg`, `--ui-panel`, `--ui-panel2`, `--ui-input`, `--ui-line`, `--ui-line-hi`, `--ui-text`, `--ui-muted`, `--ui-faint`, `--ui-mask`, `--ui-red-bg`, `--ui-red-line`, `--ui-ink`, `--ui-on-ink`, `--ui-well`, `--ui-grid`, `--ui-shadow`; `--fa` is the Arabic face). The only accent is `var(--red)` for fills and `var(--red-text)` for text (it passes 4.5:1 in both themes); the product's green, amber and blue are rendered in neutrals. Smallest text: `.ui-sm` (22 px). Replica text defaults to 26 px.

## How a slide uses it

1. Put `class="ui"` on the `<section>` (or on the replica's root) so the kit's type and colours apply.
2. Write the DOM in its **final** state (all text typed, masks on, final chips). The overview thumbnails and the PDF are DOM clones with the class `.full`, and every live state of the kit has a `.full` fallback.
3. Give the engine its build count with `data-step="1|2|…"` on any element (a slide without `data-step` has no builds; the element gets `.on` / `.now`, nothing else unless it also carries `.b`). Avoid `data-step` on an element that contains `.ico` tiles: the engine's `.now .ico` turns them red.
4. Drive the live sequence with `TLUI.seq(slide, phases)` right after the section is inserted:

```js
const slide = document.currentScript.previousElementSibling;
TLUI.seq(slide, [
  { settle(on) { el.textContent = on ? "TrustLinkTN" : ""; },
    async play(ctx) { if (!(await ctx.type(el, { cps: 22, caret: true }))) return; } },
  { settle(on) { box.classList.toggle("is-credits", on); },
    async play(ctx) { await ctx.log(logEl, 4, { every: 520 }); box.classList.add("is-credits"); } },
]);
```

`settle(true)` puts the phase's DOM in its final state at once; `settle(false)` resets it to before the phase. The sequencer: on `tl:step` with `entered` and `step 0` it resets every phase (reverse order); on `forward` it queues the phase (a phase starts when all lower ones are done; under reduced motion it settles instead); on `backward`, `instant`, `enter` and `back` it cancels and settles (`≤ step` on, `> step` off); on `tl:final` and `tl:leave` it settles everything on and hides the cursor. Every helper returns `false` when the navigation changed under it: check it after each `await` and return.

Slide-local class names must not reuse names that `deck.css` already defines for other slides (`.band`, `.rail`, `.stack`, `.wire`, `.outs`, `.pf`, `.weak`, `.so`, `.foot`, `.hull`, `.who`, `.node`, `.lane`, `.seg`, `.n` under `.now`…): prefix them or scope every rule under the slide's own class.

## Helpers (`window.TLUI`)

| call | does |
|---|---|
| `TLUI.type(el, {cps, caret, delay, tok})` | types `el.dataset.text` (or its text) one char at a time, 22 cps by default; `caret:true` shows the `.ui-caret` after `el` |
| `TLUI.log(el, n, {every, each, tok})` | reveals the next `n` authored `<span>` lines of a `.ui-log` (adds `.on`), 520 ms apart; `each(span, i)` runs per line; an array of strings appends new lines instead |
| `TLUI.mask(el, {stagger, tok})` | adds `.is-on` to one `.ui-mask` or each of a list, 160 ms apart |
| `TLUI.count(el, to, {ms, from, format, tok})` | counts a tile from 0 to `to` in 900 ms with the deck's easing |
| `TLUI.decode(el, text, {ms, tok})` | the deck's scramble into `text` (used for the cycling platform word and renamed handles) |
| `TLUI.cursor(slide)` | one fake pointer per slide: `jump(target)`, `show()`, `hide()`, `to(target, ms)`, `click(target)`; a target is an element or `{x, y}` in stage px |
| `TLUI.seq(slide, phases)` | the sequencer above; `phases` is indexed from 1 (`[null, p1, p2]` or `[p1, p2]`) |
| `TLUI.token()`, `TLUI.cancel(tok)`, `TLUI.wait(ms, tok)`, `TLUI.reduced()` | for a slide's own loops (a clock, a cycling word): create a token on `tl:step` with `entered`, cancel it on `tl:leave` |

Inside `play(ctx)`: `ctx.type/log/mask/count/decode` are bound to the phase's token, `ctx.wait(ms)`, `ctx.cursor()`, `ctx.alive()`, `ctx.reduce`.

## Classes

Frames
- `.ui-browser` — the website window, absolute at `--x/--y/--w/--h`; `.wide` is the bare-slide size (80, 86, 1760×950). Children `.ui-bar` (`.lights`, `.ui-url`, `.tagdemo`, free text) and `.ui-page` (the content, dotted grid, overflow hidden). The spec's `.ui-browser.full` was renamed `.wide` because `.full` is the engine's final-state class.
  `<div class="ui-browser wide"><div class="ui-bar"><span class="lights"><i></i><i></i><i></i></span><span class="ui-url">127.0.0.1:3000</span><span class="tagdemo mono">website</span></div><div class="ui-page">…</div></div>`
- `.ui-nav` — the site header (100 px): `.ui-logo` (rings svg + `TrustLink<b>TN</b>` + `.ui-flag`), `.ui-navpills` (`span.on` = Scanner with the red dot), `.ui-lang` (`span.on`, `.ar`), `.ui-theme` (holds `<svg><use href="#i-theme"/></svg>`), `.ui-btn.ghost`, `.ui-btn.outline`.
- `.ui-phone` — the Android frame, absolute at `--x/--y`, width `--pw` (300 by default; `.inline` for flow layout). Inside `.ui-screen` > `.ui-status` (`<span>09:00</span><span class="bars"><i></i><i></i><i></i></span>`), `.ui-body` (flex column, 12 px gap) and `.ui-tabs` (three `span`, `.on` red, each with an inline svg). A screenshot: `<img class="shot" data-shot="c5-app-market">` inside `.ui-screen`.
- `.ui-modal` — dialog card at `--x/--y/--w/--h`: `.ui-modal-h` (title + `.x`), `.ui-modal-b`, `.ui-modal-f` (buttons right).
- `.ui-win` — the claim window frame, two columns 1.6fr / 1fr.

Controls
- `.ui-btn` (`.primary` red, `.ink`, `.outline`, `.ghost`, `.off` or `[disabled]`, `.sm`; states `.hover` red ring, `.press`, `.ring`).
- `.ui-seg` — `<div class="ui-seg"><span class="on">Je suis acheteur</span><span>Je suis une boutique</span></div>`.
- `.ui-scan` — `<div class="ui-scan"><div class="in"><span class="ui-type" data-text="…" data-ph="placeholder"></span><i class="ui-caret" hidden></i><span class="keys"><span class="ui-kbd">Ctrl</span>+<span class="ui-kbd">V</span></span></div><span class="ui-btn primary scanbtn">Scanner<svg…/></span></div>`; `.ui-help` under it. An empty `.ui-type` shows `data-ph` in faint.
- `.ui-field` (mono input, may hold an svg and a `.ui-type`), `.ui-textarea` with `.ui-count`, `.ui-chips` > `.ui-chip` (`.on` ink, `.red`, `.hot`, `.mono`), `.ui-kbd`, `.ui-check` (`<div class="ui-check on"><span class="box"><svg><use href="#i-check"/></svg></span><div><div class="ui-check-l">…</div><div class="ui-check-s">…</div></div></div>`).
- `.ui-cursor` — created by `TLUI.cursor`; hidden in `.full` and under reduced motion.

Product pieces
- `.ui-console` — *Console de scan*, absolute at `--x/--y/--w/--h`, red L-brackets: `.ui-console-h` (`.dots` with three `<i>`, the title text, `.ui-clock`), `.ui-rows` > `.ui-row` (`<span class="ico"><svg><use href="#i-shield"/></svg></span><div><b>title</b><p>text</p></div>`), `.ui-radar` (`<i class="ui-sweep spin"></i><i class="c"></i><i class="d"></i><i class="d red"></i><i class="d dim"></i>`, dots positioned with `left/top` %; `.spin` turns 4 s while `.current`, `.fast` 1.2 s), `.ui-radar-l` (uppercase mono label), `.ui-log` (authored `<span class="on">` lines; a line without `.on` is hidden until `TLUI.log` reveals it; `.full` shows all), `.ui-try`. `.scanning` on the console pulses the live dot.
- `.ui-state[data-state="unverified|final|verified"]` — `<span class="ui-state hot" data-state="verified"><svg><use href="#i-shield"/></svg>Vérifié par un modérateur</span>`.
- `.ui-tier[data-tier]` (`.hot` red fill), `.ui-tierbar` (eight `<i>`, one `.cur`).
- `.ui-report` — `.ui-decide` (`.v` *Vous décidez.*, a `.ui-tier`, the rule sentence, `.close-l`), `.ui-rule` (`.ui-eyebrow` + `p` + `.ui-tierbar`), `.ui-timeline` (`div` rows: `<span>avril 2026</span>text`, `.hot`), `.ui-tiles` (`div` > `b` + `span`, `b.sm`), `.ui-rows2` (`div` rows: `<div><b>title</b><small>Vérifié par un modérateur</small></div><div class="r">oct. 2026<u>compte et type seulement</u></div>`), `.ui-sumchips`.
- `.ui-store` — `<div class="ui-store"><span class="ui-avatar">MS</span><div><div class="nm">Mode Sfax<svg><use href="#i-shield"/></svg></div><div class="hd">facebook.com/mode.sfax.demo</div></div></div>`.
- `.ui-dispute` — the public thread, absolute at `--x/--y/--w/--h`: `.ui-topbar` (`.ui-store`, `.t`, `.end` with `.ui-chip`, `.ui-dashes` of five `<i>`, text), `.ui-stateband` (`.ui-state`, date, `.vp` with `#i-eye`), `.ui-legend` (`<i></i>` solid, `<i class="d">` dashed, `<i class="o">` dotted, `.cnt`), `.ui-thread` (the rail), `.ui-entry` (`.ui-avatar` + `.ui-who` (`b`, `.tm`, meta, `.tr`) + content), `.ui-title`, `.ui-facts` (`div` > `.ui-eyebrow` + `.v`), `.ui-text`, `.ui-proofs` (`.ph-h` with `.ui-eyebrow` and `.o`; `.tiles` > `.tile` > `.ui-proof` (`.pn` badge, `.m` masked badge, `.pop`) + `.cap`), `.ui-sep` (`VÉRIFICATION<i></i><small>avant toute publication</small>`), `.ui-verif` (`.tk` tick circle, text, `.tm`), `.ui-reply` (an entry whose `.ui-who` holds `.rp` *Réponse*, `.hot`).
- `.ui-mask` — a redaction holding the real words: visible with a dashed red underline until `.is-on`; `.fixed` for a box with no known value (give it `&nbsp;` content or a `min-width`); `.hatch` for the claim window's preview; forced on in `.full` and `.at-end`.
- `.ui-claim` — the claim window: `.ui-claim-h` (`.ui-plus`, `.t`, `.s`, `.x`), `.ui-sec` (`.ui-tick` (`.on`) + `.t` + content), `.ui-kinds`, `.ui-found`, `.ui-willmask`, `.ui-preview`, `.ui-checklist` (`div` rows, `.no`), `.ui-footer` (`.prog` of ten `<i>` (`.on`), text, `.ui-kbd`, `.ui-btn`).
- `.ui-chat` — `.ui-chat-h` (`.ui-eyebrow`, `.t`, `.w`, `.ui-chip`, `.ui-price`), `.ui-daterule`, `.ui-bubble.me|.them|.sys`, `.ui-time.me|.them`, `.ui-warncard` (svg + `<div><b>…</b><p>…</p></div>`), `.ui-compose` (`.row` > `.pb` + `.ui-field` + `.ui-btn`; `.ui-foot`).
- `.ui-composer` — `.top`, `.as`, `.ui-field`, `.ui-textarea`, `.ui-refusal` (svg + text with `.ui-badword` and `<u>`), `.tools` (`.sp` spacer), `.ui-btn.off`, `.ui-foot`.
- `.ui-offline` (svg + `<div>text<small>…</small></div>`), `.ui-watermark` (an inline svg: `<svg class="ui-watermark" aria-hidden="true"><defs><pattern id="wm12" width="320" height="72" patternUnits="userSpaceOnUse" patternTransform="rotate(-18)"><text x="0" y="44">0A3A3435 · @chic.shop</text></pattern></defs><rect width="100%" height="140%" fill="url(#wm12)"/></svg>`, one unique pattern id per slide; `.drift` slides the rect up 40 px over 12 s; a pattern keeps the page fonts and never overflows its host), `.ui-toast` (`.err`, `.show`), `.ui-ocr` (`<span class="ui-ocr on"><i class="tag">Numéro</i>26 510 105</span>`, `.fill` solid), `.ui-list` (`div` rows: `.tm`, text, `.who`).
- `.ui-pagecard` (`.pcf` platform line with `<b>` handle and optional `.ui-avatar`, `.hd`, `.sq` of three `<i>`), `.ui-label` (mono rows + `.bc` barcode), `.ui-post` (`.hd` with `.ui-avatar`, `p`, `.nf` faint lines), `.ui-note` (`.t` + `div` rows).

Helpers
- `.ui-eyebrow` — the product's spaced mono label (uppercase by CSS).
- `.ui-in` — enter animation driven by the slide's `.enter` class: `style="--d:450ms"` sets the delay, `--dy` the rise (12 px), `--ds` the start scale. Reduced motion fades.
- `.ui-it` — an item revealed later: `.is-off` hides it; `.full` shows everything.
- `.ui-live` — paused when the slide is not `.current` or in `.full`.
- `.ui-dim` — fades to .35 under a `.dimmed` ancestor or with `.is-dim`.

## Sizes that do not hold the spec's content

- `.ui-dispute` at the spec's 880×846 with the whole slide-9 thread (two entries, four facts, two proof tiles, two separators, the verification line and the reply) is about 150 px too tall and 30 px too wide at the kit's defaults, even after the compact defaults (title 34 px, proof tiles 200×120 inside a dispute, 12 px thread gap). The builder of slide 9 must trim inside its own scope: shorter `.ui-text` lines, two facts instead of four on one row, or a 900 px-tall frame.
- `.ui-phone` at `--pw:300px` holds about 275 px of text width: three `.ui-tabs` labels fit, a `.ui-tiles` row fits two tiles at most, long product lines wrap. Slide 1 uses `--pw:380px` for that reason.
- The engine's bottom chrome (author line at y ≈ 1004–1034 and the progress rail) is drawn over any slide that is not `data-chrome="bare"`: a phone or a card must end above y ≈ 998.

## Checks done on the foundation

`node engine/check.mjs . --theme all --slides 1-5` exits with only the pre-existing film line (`trustlinktn-demo.mp4 · ERR_ABORTED`, a media fetch the browser aborts; it already appears in earlier reports of this deck and is not caused by the kit). Both themes exported with `node export-pdf.mjs [--theme dark] --png <dir>`; the kit page of every class was rendered in both themes without a clipped kit element.
