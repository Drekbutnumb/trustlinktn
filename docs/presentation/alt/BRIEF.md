# Brief: alternative slides for the TrustLinkTN defence deck (one part)

You build 4 ALTERNATIVE slides for ONE part of an existing HTML presentation. Each new slide must be a candidate to REPLACE an existing slide of that part: same subject and same real facts, but a far more advanced, beautiful, animated visualization. Same visual theme. The user will pick favourites and swap them in, so they must work inside the existing engine unchanged.

## Where things are (read these first)
- Deck folder: <repo>/docs/presentation/
- Current deck (37 slides): index.html. Its engine: deck.js. Its theme: deck.css (variables at lines 5-6 and 211-212), scenes.css, dfd.css, v5.css, v6.css, v7.css.
- Longer version of the deck source (45 slides, same markup, with more slides and speaker notes): docs/presentation/alt/source-long.html
- Project facts: <repo>/docs/project-context.md (and the speaker notes in <aside> of the existing slides). NEVER invent numbers, names or features: use only facts you find there. If you need a number you cannot find, show no number.
- Gallery that loads your slides: docs/presentation/gallery.html (do not edit it). It fetches alt/partN.html, then loads deck.js, then alt/partN.js. CSS alt/partN.css is linked in its head.

## Your files (write ONLY these three; they exist and are empty)
- alt/partN.html: ONLY `<section>` elements, nothing else (no html/head/body/script/style tags).
- alt/partN.css: every selector scoped under `.alt-pN` (your section class), e.g. `.alt-pN .orbit{...}`. Keyframe names prefixed `pN-`.
- alt/partN.js: one IIFE, no globals, no libraries, no network.

## Engine rules (deck.js, unchanged)
- Stage is 1920x1080 CSS px, scaled to the window. A `.slide` has padding 92px 112px 158px (the bottom 158px is reserved for the speaker bar: keep content above y=920).
- Each section: `<section class="slide alt-pN" data-part="N · <part name>" data-title="<short title>">`. Optional extra classes from the deck (`center`, etc.).
- Top of each slide: `<div class="kick a">ALT N.k <b>· replaces “<title of the existing slide>”</b></div>` then `<h2 class="a">Short headline with one <em>key words</em>.</h2>` (look at existing slides for the style).
- `.a` = animates in when the slide opens (stagger automatic). `.f` = one press of Space reveals it (in order). `data-step="k"` on any element: the engine adds class `on` when press-count >= k and `cur` when == k. `section.dataset.cur` = current press count; the active slide has class `active`.
- Drive your JS animations from the DOM state, NOT from deck internals: in partN.js use a MutationObserver on each of your sections (attributes: class, data-cur). When a section becomes `.active`, start/restart its animation; when it stops being active, stop its requestAnimationFrame loops and timers (performance). React to `data-cur` changes to play the step's animation. Going back (fewer presses) must also show the right state.
- Speaker notes: `<aside>Say: ...</aside>` in plain, simple English (the speaker is not a native English speaker), mark presses with (press).
- Each slide: 1 to 6 presses. Each press must reveal real information, not decoration.

## Look and feel (must match the deck)
- Use ONLY the deck's CSS variables: --bg --bg2 --panel --panel2 --line --line2 --text --muted --faint --red --redt --reds --mint --mints --amber --blue --paper --ink, fonts --fd (headings, Space Grotesk) --fs (text, IBM Plex Sans) --fm (data, JetBrains Mono), easing --ease, actor colours --c-visitor --c-buyer --c-store --c-delivery --c-moderator --c-admin --c-ext. No new fonts, no hard-coded colours except inside canvas code, where you must read the variables with getComputedStyle so both themes work.
- The deck opens in LIGHT mode (`<html class="light">`); the L key switches to dark (removes `light`). Both themes must look right and be readable (check both).
- The only strong accent is the red (--red / --redt). Purposeful, smooth, "extreme but serious" motion: SVG path drawing, particles, flows, morphs, counters, physics/force layouts, canvas visualizations, 3D-ish CSS transforms. No cartoon, no folklore, no emoji. Text sizes >= 20px on screen; titles like the deck.
- prefers-reduced-motion: show the final state of each step without movement.
- Images: only from assets/ (paths relative to docs/presentation/, e.g. `assets/shots/dispute.jpg`; each shot has a -dark twin; see how existing slides use `img.lt` / `img.dk`). Icons: the deck's SVG sprite (`<svg class="ic"><use href="#i-shield"/></svg>`; ids: i-user i-shop i-chat i-box i-truck i-cash i-photo i-check i-x i-half i-shield i-robot i-lock i-eye i-link i-search i-server i-db i-phone i-web i-warn i-users i-flag i-cloud i-fig).
- No comments in code (project rule): no HTML/CSS/JS comments at all.

## Check your work (required)
1. `node --check alt/partN.js` must pass. Your HTML must contain only well-formed <section> elements.
2. Look at every slide and every press in the built-in browser, in YOUR OWN TAB ONLY: create it with tabs_create, never touch other tabs. The static server already runs: open http://127.0.0.1:8765/gallery.html?part=N (use 127.0.0.1, not localhost). Set your tab to 800x450 with resize_window (tabId = yours) so screenshots show the whole stage. Slide 1 of the gallery is a title; yours follow. Navigate with keys: a number then Return jumps to a slide, Space = next press, L = light/dark. After editing a file, reload with cache bypass: run `await fetch('alt/partN.html',{cache:'reload'}); await fetch('alt/partN.css',{cache:'reload'}); await fetch('alt/partN.js',{cache:'reload'}); location.reload()` in your tab. Check: nothing overlaps or overflows the 1920x1080 stage, every press shows something real, light AND dark look right, the console has no errors (read_console_messages).
3. At the end, reset your tab's size (resize_window preset desktop) and close your tab (tabs_close).

## Report back (short)
For each slide: its title, which existing slide it replaces, what the visualization does in one line, number of presses. Then anything you could not do. Do not touch any other file. Do not commit.
