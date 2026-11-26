# Handoff: alternative slides, round 2 (written 26 November 2026)

You are continuing work on the TrustLinkTN defence presentation. Read this whole file first, then `docs/presentation/alt/BRIEF.md` (the rules every slide follows) and `docs/presentation/alt/creative-direction.md` (the concepts). Work on the branch this file was pushed on and push your commits to it.

## The user
- Final-year student (PFE), non-native English speaker: short, plain, direct answers.
- The defence: 20 minutes maximum, in English, in front of a jury, from a local laptop (nothing is hosted). The live demo is NOT part of this presentation (it happens in a separate technical presentation).
- Project rules that apply here (see `CLAUDE.md`): no comments in any code (HTML, CSS, JS, Python); facts only, never invented numbers; never labels like "scammer"; private people never listed.
- Do NOT edit the main deck (`docs/presentation/index.html`, `deck.js`, `deck.css`, `scenes.css`, `dfd.css`, `v5.css`, `v6.css`, `v7.css`) unless the user asks. New work goes in `docs/presentation/alt/`, `gallery.html`, and the token copy described below.

## What exists (all committed on this branch)
- `docs/presentation/index.html` + CSS + `deck.js`: the main deck, 37 slides for 20 minutes. `TrustLinkTN-presentation.html` is the same deck as one self-contained file; `TrustLinkTN-presentation-long.html` is the older 45-slide version (single file). `docs/presentation/alt/source-long.html` is the 45-slide SOURCE (same markup as index.html, more slides and notes): use it to read facts.
- `docs/presentation/gallery.html`: a page that loads the deck's theme and engine, then the alternative slides from `alt/part<N>.html` (+ `.css`, `.js`). Load order: 9a, 1, 2, 7, 3, 4, 8, 5, 9, 6. `?part=N` loads only one part. It needs an http server (it fetches the fragments).
- Round 1, DONE and checked (every slide at its last press, light mode; dark spot-checked; no console errors): 25 slides in `alt/part1` … `alt/part6` (Context 4, Solution 4, Design 4, What was built 5, Validation 4, Conclusion 4). One privacy bug was fixed (a phone number in the public-view example of `part4` was only half masked).
- `TrustLinkTN-alternative-slides.html`: the gallery packed into one offline file (made by `alt/pack_gallery.py`). Rebuild it after any change.
- `alt/creative-direction.md`: a critique of the deck and ~30 slide concepts written by Fable (the user asked for it). Read sections 0 (numbers to settle), 2 (concepts) and 3 (cross-deck ideas).
- `alt/BRIEF.md`: the exact rules for building a slide (engine, theme, files, checks). Follow it.
- Round 2, NOT done: `alt/part7.*`, `alt/part8.*`, `alt/part9.*`, `alt/part9a.*` exist but are EMPTY. `alt/token.css` and `alt/token.js` are unfinished drafts from a stopped helper (you may reuse or rewrite them); `index-token.html` does not exist yet.

## Your job: round 2
The user said yes to building Fable's top picks. Build these, as advanced and beautiful as possible, same theme, real facts only. Each slide's kicker says either which slide it replaces (`ALT N.k <b>· replaces “…”</b>`) or where it goes (`ALT N.k <b>· new, after “…”</b>`).

### Part 7 (files `alt/part7.*`, section class `alt-p7`, data-part "2 · Solution"), 3 new slides
Facts: `CLAUDE.md` "Hard rules", `docs/project-context.md` sections 4, 8b, 8c, 17.
1. Concept 2D "The other side of the card" (the store's side, the biggest gap of the deck): buyer → store claims are public threads (buyer shown as the anonymous "Acheteur"); store → buyer claims are private and only verified stores can file them; a verified store checking a buyer enters the full number and gets a buyer report (reviewed claims only: count, different stores, month, type, status, outcome, buyer replied; never the reporter's identity, evidence or dismissed claims), watermarked and logged; the buyer sees who looked. A 3D card flip public → private, the report building field by field, forbidden fields staying empty, a watermark.
2. Concept 2C "Three states, one needle": Non vérifié (automatic proof checks passed, weight 0) → Revue finale (AI fast-track, weight 0) → Vérifié par un modérateur (counts in the score). The AI never blocks, hides, dismisses or judges; only the moderator's decision moves the needle. Show no number you cannot find in the docs.
3. Concept 2E "One proof, four viewers": the reporter sees the original; the reported side only once a moderator approved the claim (the moderator confirms the reported number/store appears in the proof); staff (every look logged); everyone else only a masked copy, and a masked FILE goes public only after a moderator confirmed its masking. Real screenshot from `assets/shots/` with animated masks and gates.

### Part 8 (files `alt/part8.*`, class `alt-p8`, data-part "4 · Realisation"), 3 slides
1. Concept 4C "A photo's fingerprint, computed here": a real photo from `assets/story/` → 32×32 grey → a real DCT-II in the slide → 64 bits; a recompressed copy made in the slide gives a small Hamming distance, another photo a large one; every number computed live ("computed in this slide"); last press "a match only suggests a link; a moderator confirms". (`part4` slide ALT 4.1 already computes a small pHash: yours is the full step-by-step version.)
2. Concept 4A "The curve you cannot climb alone": S = 100 × (1 − e^(−ΣW/2)) drawn large with a live marker; same-circle friends grow a blob (metaballs or an SVG goo filter) but the marker does not move; each independent group climbs, less each time; the real public-level rule from the deck notes and project-context (one group at weight 1 gives 39.3). Optional keys: listen on window only while the slide is active; never use Space, arrows, Enter, digits, O N F L B P T Q ?.
3. Concept 4D "Masked before your eyes": `assets/story/ocr-chat.jpg` with the 13 real OCR boxes (copy their coordinates from the slide "The AI at work, for real" in index.html); boxes with a number or a name turn red, pixelate in steps (canvas mosaic), the masked copy waits at a gate until a moderator stamps "masking confirmed", then moves to a "public" column; the original stays "private".

### Part 9 and 9a
- `alt/part9a.*` (class `alt-p9a`, data-part "Opening"), 1 slide loaded first: the cold open before the title: an empty stage, one grey chat bubble "You can no longer message this account." and Amira's 65 DT; one press shows "65 dinars paid. This is the last message Amira got. Who can she tell?". Kicker `ALT 9a <b>· new, before the title</b>`.
- `alt/part9.*` (class `alt-p9`), 3 slides:
  1. Concept 5E "Eight attacks, eight answers" (data-part "5 · Validation", new): the platform in the centre, the eight attacks of the anti-abuse table (`docs/project-context.md` section 4) arrive as arrows, each stopped by its named counter-measure, one press per pair (4 presses), plain words.
  2. Concept 5C "What 93 ms feels like" (data-part "5 · Validation", strengthens "It is fast"): a pad lights exactly 93 ms after the press (performance.now), "95% of answers at 10,140 people at the same time"; then the normal-day median from the slide's notes; then 4,997 requests every second and 0 errors in 1,868,214 requests. Keep the delay under reduced motion (it is not movement).
  3. Concept 6A "Amira, again" (data-part "6 · Conclusion", replaces "Before and after"): two synced film strips: her old story in grey (Instagram page, chat, delivery, wrong item, blocked, group post) and the same days with TrustLinkTN (checks the link first, files a claim with her two photos, Best Deals answers in the same thread, a moderator records "different product", the record survives the rename). Photos from `assets/story/`, screenshots from `assets/shots/`; invented names only (Amira, Best Deals, ColisExpress).

### The proof token (cross-deck, concept in creative-direction section 3)
- Files: `alt/token.css` (prefix `.tk-` / `#tk-token`, keyframes `tk-`), `alt/token.js` (one IIFE), and `docs/presentation/index-token.html` = a COPY of index.html that links the two files (CSS in head, script after deck.js) and adds `data-token="<state>"` anchor elements (empty, absolutely positioned, sized) inside the slides where the token rests. Never edit index.html itself.
- token.js creates one fixed element: a small framed thumbnail of Amira's photo of the wrong item (from `assets/story/`), red-cornered frame. It observes which section is `.active` (MutationObserver on class and data-cur), finds that slide's `[data-token]` anchor and moves the token there (smooth FLIP/spring, scales to the anchor); with no anchor it rests small in a corner (or hides on dividers).
- States along the 37 slides (check each slide first, adapt): taken (her story), missing (empty dashed frame, "no proof", on "Nobody can prove anything"), attached (the four-steps slide), travelling (data flow / architecture), fingerprinted (identity graph: scan line, bits), weighed (claim weight: a weight tag), read (OCR: boxes), masked (privacy: a mask bar), surrounded by tests (tests slide: ring of dots), stamped "Vérifié par un modérateur" on the closing slide (ink-edged stamp). Never cover slide content; place anchors in free space after looking at each slide; readable in light and dark; reduced motion = jump without movement.
- Then make a single-file version `TrustLinkTN-presentation-token.html` (same inlining approach as `alt/pack_gallery.py`: CSS and JS inlined, every `assets/...` reference turned into a data URI).

## How to run and check
- Serve the folder (the gallery fetches files): `python3 -m http.server 8765 --bind 127.0.0.1 --directory docs/presentation`, then open `http://127.0.0.1:8765/gallery.html` (or `?part=7`), `index-token.html`.
- Keys in the deck engine: a number then Enter jumps to that slide; Space = next press; ← back; L = light/dark; O = overview; N = notes.
- The engine marks the shown slide with class `active` and the press count in `section.dataset.cur`; `.f` elements appear one per press; `data-step="k"` gets class `on`/`cur`. Drive your JS from those (MutationObserver), never from deck.js internals.
- Checks for every file: `node --check alt/part<N>.js`; HTML = only `<section>` elements; no comments; content inside the 1920×1080 stage and above y=920; light AND dark; no console errors; going back shows the right state; reduced motion shows final states.
- If you have a browser tool, look at every slide and every press (a stage of 800×450 shows it whole). Note: some embedded browsers report prefers-reduced-motion; to see motion, test with a temporary forced-motion copy, never by changing the reduced-motion handling in the files.
- If you have no browser tool: at least run the checks above and, if possible, a headless run with Playwright (it is a dev dependency of `frontend/`: `cd frontend && pnpm install && pnpm exec playwright install chromium` may be needed) that opens the gallery, presses through every slide and collects console errors.
- When done: `cd docs/presentation && python3 alt/pack_gallery.py` rebuilds `TrustLinkTN-alternative-slides.html` (it already includes parts 7, 8, 9, 9a). Commit with clear messages and push to this branch.

## Facts to settle (tell the user, do not silently change the deck)
- AI checks: the deck and the report say 12; `backend/app/services/ai/checks.py` now defines 14 (`kind_matches`, `dates_by_file` were added). Round-1 slides keep 12.
- The OCR slide shows both "130 ms" and "686 → 304 ms per image".
- The claim-weight slide uses 0.6 for "the store answered"; the outcomes table has 0.3 (contradicting evidence) and 1.0 (not contradicted).
- "Four promises" says "8 rules in total" and shows 4.
- In the report's figure 2.1 the delivery company representative has a generalization arrow to Buyer; the slides say it "stands apart".

## Not part of this job (context only)
- SMS codes now go through GatewayAPI (`SMS_PROVIDER=gatewayapi`, provider in `backend/app/services/sms.py`); GatewayAPI must still approve Tunisia for the user's account. A local control panel lives in `tools/control/`. None of this needs work in this task.

## When you finish, tell the user (short, plain English)
What you built (one line per slide), what you checked and how, the facts still to settle, and where the files are. Do not swap anything into the main deck unless the user asks.
