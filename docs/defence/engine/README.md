# Deck engine — the authoring contract

One engine, several decks. A deck is a folder under `docs/defence/versions/`. Copy `versions/_starter/` to start one.

## Folder layout

```
versions/<name>/
  index.html          loads the engine, the theme, one script per slide, then version.js
  theme.css           the deck's themes and its own slide styles
  version.js          Deck.config(...) and optional hooks (may be omitted)
  slides/01-title.js  one file per slide, numbered in order
  slides/02-....js
```

`index.html` is always this shape (scripts at the end of `body`, nothing else in it):

```html
<!doctype html>
<html lang="fr" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>TrustLinkTN · Soutenance</title>
<link rel="stylesheet" href="../../engine/engine.css">
<link rel="stylesheet" href="theme.css">
</head>
<body>
<script src="../../engine/engine.js"></script>
<script src="slides/01-title.js"></script>
<script src="slides/02-problem.js"></script>
<script src="version.js"></script>
</body>
</html>
```

Reordering slides = moving a `<script>` line. Editing one slide = editing one file. Works by double-clicking `index.html` (file://) and over http when the server root is the repository root (fonts live in `frontend/public/fonts`). The launcher `docs/defence/versions.html` lists every deck from `versions/manifest.js`: add your deck there (`folder, title, kind, language, description, slides`).

## API

```js
Deck.slide({
  id: "problem",            // unique, used in the DOM id and the overview
  class: "s-problem",       // optional class on the <section>, for theme.css
  title: "One sale, two risks",
  part: "The problem",      // section name for the progress bar and the overview
  time: 60,                 // seconds budget, shown in the presenter
  notes: `Spoken script. [Brackets] are highlighted as placeholders.`,
  html: String.raw`...`,    // the slide body, laid out on a 1920×1080 stage
});
```

`Deck.config({...})` in `version.js` (or before the slides), all optional:

| key | default | meaning |
|---|---|---|
| `title` | `<title>` | deck name (presenter header, stage label) |
| `lang` | `<html lang>` | chrome strings: `"en"` or `"fr"`; `strings: {...}` overrides any key |
| `themes` | `["dark"]` | theme names, or `{ name, label, dark }`; names containing "dark" count as dark |
| `theme` | first | default theme when nothing is remembered |
| `key` | path | storage key for the remembered theme and the presenter link |
| `parts` | order of appearance | explicit order of part names |
| `buildBase`, `buildStagger`, `buildDuration` | 240, 190, 650 ms | build timing |

Other calls: `Deck.on("ready" | "slide" | "theme", fn)`, `Deck.go(i)`, `Deck.next()`, `Deck.prev()`, `Deck.setTheme(name)`, `Deck.setBlack(on)`, `Deck.setStepMode(on)`, `Deck.openOverview()`, `Deck.openPresenter()`, `Deck.fullscreen()`, `Deck.settled()`, `Deck.esc(text)`; getters `Deck.index`, `Deck.step`, `Deck.current`, `Deck.slides`, `Deck.theme`, `Deck.themes`, `Deck.mode` (`deck` | `presenter` | `export`).

Inside a slide: `data-go="<slide id or number>"` on any element jumps there; `data-no-nav` on an element stops a click from advancing. Real controls (`a[href]`, `button`, `input`, `select`, `textarea`, `video`) never advance.

## Builds

`data-build="1"`, `"2"`, … on any element (HTML or SVG). The slide opens and the groups appear by themselves, staggered, no key press. `data-build-delay="400"` sets one element's delay in ms. The engine adds the class `build`, then `on`; the default effect is a fade and a 14px rise, overridable in `theme.css` (`.s-x .build`, `.s-x .build.on`). Key `S` turns on step mode (next reveals the next group before changing the slide); the control bar shows the mode.

## Themes

Declare each theme as a `:root[data-theme="name"]` block in `theme.css` and list the names in `Deck.config({ themes })`. The engine ships complete `dark` and `light` palettes, so a block only needs what it changes. `T` cycles, the choice is remembered. The engine also sets `data-scheme="dark|light"` on `<html>`:

- `<img src="x.png" data-dark="x-dark.png">` swaps the file with the scheme;
- `.only-dark` / `.only-light` show an element in one scheme only.

Tokens every theme may set: `--bg --bg-2 --panel --panel-2 --fg --fg-2 --fg-3 --line --line-2 --red-text --red-soft --shadow --letterbox --chart-1 … --chart-5 --chart-grid`. `--red` is the only accent (#E70013): use it for fills and lines, `--red-text` for text (it passes 4.5:1 in both schemes). Keep text at `--fg`, `--fg-2` or `--fg-3`, all ≥ 4.5:1 on `--bg` and `--panel`.

## Layout helpers (engine.css)

- Stage: `.slide` is a flex column, padding `--pad-top 84px / --pad-x 112px / --pad-bottom 84px`, gap `--gap 36px`. Keep every text inside the 48px safe margin (the checker enforces it).
- Type scale: `--t-xs 20 · --t-sm 24 · --t-md 28 (body) · --t-lg 36 · --t-xl 52 (h2) · --t-2xl 76 (h1) · --t-3xl 120`. Fonts: `--font-display` (Space Grotesk), `--font-text` (IBM Plex Sans), `--font-mono` (JetBrains Mono), `--font-arabic`, `--font-serif` (Georgia/Cambria, offline).
- Text: `.eyebrow` (+ `<span class="idx">02</span>`), `.lead`, `.sub`, `.small`, `.tiny`, `.mono`, `.serif`, `.ar`, `.muted`, `.soft`, `.red`, `.brand` (`TrustLink<b>TN</b>`), `.kbd`, `.badge` (`.red`), `.rule` (`.red`).
- Boxes: `.card` (`.flat`, `.accent`, `.red`), `.stat` (`.num` + `.lab`, `.num.sm`), `.list` (`.check`, `.num`), `table.table`, `.foot` (bottom line inside the safe area).
- Grids: `.cols-2 .cols-3 .cols-4 .cols-2-1 .cols-1-2 .cols-3-2 .cols-2-3`, `.row`, `.stack` (`.sm`), `.center`, `.text-center`, `.stretch`. Add `.fill` to the one block that should take the remaining height; `.fill.cols-*` then has definite rows so figures and phones can use `height:100%`. `.rows` = a `1fr auto` column (figure above its caption).
- Figures: `.figure` (cover, top-aligned; `.contain`, `.bare`; optional `<figcaption>`), `.phone` (750×1624 frame), `.chart` (an SVG that fills its box; text classes `.lab .val`, series `.s1 … .s5`, `.accent`, `.grid`, `.axis`, `.line`).
- Images come from the report by relative path: `../../../report/figures/screens/<name>.png` (`-dark`, `-app`, `-app-dark` variants), `../../../report/figures/composed/*.jpg`, `../../../report/uml/out/*.png`. Read the image before placing it; the caption must say what it really shows.

Safe defaults already on: `box-sizing`, `min-width:0`, `overflow-wrap:anywhere`, `text-wrap:balance` on headings. Never give a text container a fixed height; let the checker tell you when a slide is too full.

## Keys

Space, →, ↓, PgDn, Enter, click, left swipe: next · ←, ↑, PgUp, Backspace, right swipe: previous · Home/End · digits + Enter · G or Esc: overview · F: full screen (Esc leaves it) · P: presenter · N: notes · B or `.`: black · T: theme · S: step mode · H or `?`: help. Control bar at the bottom, hides 2.5 s after the mouse stops. URL `#n` keeps the slide; `?export` stacks every slide for PDF; `?check` outlines overflow; `?theme=name` forces a theme; `?presenter` is the presenter window.

## Commands (from `docs/defence`)

```
node engine/check.mjs versions/<name> [--theme all|dark] [--sizes 1920x1080,1366x768] [--slides 3,7-9] [--out report.json]
node engine/export.mjs versions/<name> [--theme light] [--png <dir>]   writes versions/<name>/<name>.pdf (or <name>-<theme>.pdf)
node engine/test.mjs versions/<name>                                   drives keys, bar, overview, presenter sync, hash
```

`check.mjs` must exit 0 before a deck is done. It renders every slide at 1920×1080, 1366×768 and 1280×720 in every theme and reports clipped content, text outside the 48px margin, overlapping text, ellipsis and line-clamp cuts, content leaving a bordered box, SVG text outside its drawing, unloaded or stretched images, failed fonts, console errors and failed requests. `data-check-ignore` on an element skips it and its children (use it for deliberate overlaps only).

The overlap check compares text-run rectangles (Range.getClientRects) and ignores overlaps up to 2 px taller than overlapTol.

## Probe protocol (any deck, for check.mjs)

`window.DeckProbe = { count(), go(i), settled(): Promise, themes()?, setTheme(name)?, root()?, info(i)? }` — the engine exposes it; another deck only needs `count`, `go` (0-based, final build state, instant) and `settled` (resolves when fonts, images and transitions are done).

## Rules

No comments in any HTML, CSS or JS. Fully offline: no CDN, no network font, nothing installed. Only the flag red as accent, never folklore or tourist imagery. Contrast ≥ 4.5:1 (large text ≥ 3:1) in every theme. Calm, purposeful motion; `prefers-reduced-motion` turns it off (already handled). Facts only on slides, never labels.
