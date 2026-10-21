# REDESIGN — the main defence deck as the product itself

Spec for the builders of `docs/defence/index.html` (40 slides). Written 21 October 2026 after studying `deck.js`, `deck.css`, every `slides/*.js`, the four other decks in `versions/`, `frontend/src/styles/tokens.css`, `frontend/messages/fr.json` and the screens in `docs/report/figures/screens`. Everything below is buildable with HTML, CSS, SVG and small JS on the existing engine. Nothing in it changes the deck's keys, presenter, overview, control bar, `CONFIG` or the backup film.

---

## 0. Ground rules (read first, they override taste)

1. **Facts are frozen.** Every number, page name, state, demo name and limit stays exactly as on today's slides and notes (checked against the code on 20 October 2026). The spec cuts words; it never changes a fact. When in doubt, the current `slides/NN-*.js` wins.
2. **Words that never appear:** scammer, fraud, arnaque, escroc, guilty, fake seller, or any label on a person or a store. Public states are only *Non vérifié*, *Revue finale*, *Vérifié par un modérateur*. Tiers only as the product names them (*Aucun signalement, En examen, En examen final, Un signalement, Plusieurs signalements, Corroborés, Contesté, Résolu à l'amiable*).
3. **Demo names only:** Chic Store (`instagram.com/chic.store.demo`), Mode Sfax (`facebook.com/mode.sfax.demo`), BestDeals (`tiktok.com/@bestdeals.tn.demo`, former `@bestdeals.demo`), Gold Phones Ariana, Electro Bizerte (`@electro.bizerte.demo`), montres.sousse.demo, Amira, Youssef, ColisExpress. Every chat and list on a slide is "invented · demo data" and says so in a chip.
4. **One accent:** `#E70013` through `var(--red)` / `var(--red-text)`. Nothing green, amber, blue or teal, even where the product uses them (tier colours, the WhatsApp green, the buyer/store legend, the offline band): the replica renders those in neutrals, and red marks only the thing the jury must look at *now*.
5. **Projection sizes on the 1920×1080 stage:** any sentence the jury must read ≥ 28 px; labels, chips, mono captions ≥ 22 px; nothing thinner than weight 400; contrast ≥ 4.5:1 in both themes (large text ≥ 3:1). Replicas of the product are drawn at about 1.5× the product's own scale so their text passes the same rule.
6. **Offline, no comments, local fonts only** (`frontend/public/fonts`: Space Grotesk, IBM Plex Sans, IBM Plex Sans Arabic, JetBrains Mono). Images by relative path from `../report/figures/...` and `../report/uml/out/...`, read with the Read tool before placing.
7. **Reduced motion:** every live effect reads `detail.reduce` (or `matchMedia("(prefers-reduced-motion: reduce)")`) and jumps to its final state. `node engine/check.mjs` renders with reduced motion, so the final state must be correct without any animation.
8. **The authored DOM is the final state.** A slide file is written as it looks when all builds are done (full typed text, masks on, final chip). The slide's JS, on `tl:step` with `entered === true` and `step === 0`, undoes that to the start state and replays it phase by phase; on `tl:leave` it restores the final state. This is what makes the overview thumbnails (DOM clones without listeners), the PDF export and the checker correct. CSS keyed on `.at-end`, `[data-step].on` and `[data-at="n"]` is the fallback for every live state.
9. **Placeholders on the title stay:** `[Company]`, `[Name]`, `[Name]`, `[2026/2027]`, styled `.ph` as today. Author line everywhere: *Ghazi Slema · Esprit School of Business*.
10. Keep every slide's `class`, `id`, `data-label`, `data-part`, `data-time`, `data-chrome` and `data-appendix` exactly as today. The main talk stays 1,195 s ≈ 20 minutes.

---

## 1. The idea, and the visual system

### 1.1 The talk in three sentences

1. The jury never sees a slide *about* the product: every slide **is** the product, rebuilt live in HTML and CSS, and the rule being explained is the thing moving on screen.
2. Each slide shows **one mechanism in motion** (a word being masked, a number being hidden, a claim travelling to a moderator, a score that refuses to climb) with the fewest words that still say what is true: a title, one living picture, and at most a dozen words of body; everything else is spoken from the notes.
3. The deck opens as the website itself with the Android app in hand, and closes on the same scan box waiting for the jury's questions, so the whole defence reads as **one session on TrustLinkTN**.

### 1.2 The one grammar every slide follows

Zones on the stage (1920×1080, slide padding 150 / 120 / 120 / 120 as today):

| Zone | Where | What |
|---|---|---|
| **A · Claim** | `eyebrow` at y 150, `h2` right under | One sentence with a verb, ≤ 9 words. It is the message, not a topic ("A person decides, on what the evidence shows." not "Moderation"). |
| **B · Stage object** | y 300 → 940 | One living thing: an interface replica, an animated diagram, or one figure. Never two competing objects. |
| **C · Callouts** | a column of ≤ 4 numbered points (`.calls`), left or right of B, 620–720 px wide | Title ≤ 6 words at 30 px, line ≤ 10 words at 28 px. Each callout owns one build step and one spot on the stage object. |
| **D · Close** | bottom-left, `.close` 31 px | Optional. One line, the red half is the point. |

Two templates cover slides 6–23: **T1 "device + callouts"** (stage object 880–1000 px wide on one side, callouts on the other) and **T2 "wide stage"** (object 1680 px wide, callouts under or over it). Title and thank-you are **T0 "bare"** (`data-chrome="bare"`, the interface fills the stage).

**How a jury reads a slide in three seconds:** the h2 says the rule (1 s); the stage object shows it (1 s); exactly **one red thing** on the stage says where to look now (1 s). Rule of red: at any moment one element is red (the current callout number, the current chip, the cursor, the comet); the previous one returns to neutral when the next lights. No other red than the product's own red buttons inside replicas.

### 1.3 How slides move

- **Enter:** the beam (existing) sweeps once; `.sr` elements rise in reading order (existing `--d` timing). Replicas do not bounce: they fade and settle (`rv`), like the product's own `--ease-emph`.
- **Builds play by themselves** (`AUTO_FIRST` 650 ms, `AUTO_MS` 750 ms, unchanged). A slide with a longer live sequence (typing, a cursor) owns its timeline through `TLUI.seq` (section 2.3): each `tl:step` *requests* a phase, and phases run in order, each waiting for the previous one. The presenter talks 45–60 s per slide; every live sequence finishes within 12 s.
- **Shared element:** `data-vt="brand"` on the typed wordmark of the title flies into the deck's watermark on the way to slide 2 (the engine already pairs `brand` with `#wm`). Q&A keeps its `data-vt="qN"` pairs.
- **Reduced motion:** phases settle at once; cursor, comets, scan sweeps, pings and typing are not shown.

### 1.4 Type and colour inside replicas

- Replicas use the kit tokens `--ui-*` (section 2.1), which mirror the product's `tokens.css` in both themes, so a replica looks like the real page on a dark or a light projector. Deck panels keep the deck's own `--panel`.
- Headings Space Grotesk, UI text IBM Plex Sans, every identifier/number/time JetBrains Mono, Arabic IBM Plex Sans Arabic (600). Product words stay French and exact (`Scanner`, `Vérifier`, `Déposer une réclamation`, `Envoyer la réclamation`, `Approuver`, `Confirmer`, `Retirer`, `Rapport acheteur`, `Mes litiges`, `Ma boutique`, `Marché`, `Messages`, `Communautés`, `Preuves à masquer`). The deck's own words are English.

---

## 2. The INTERFACE KIT (foundation builder)

Two files. `deck.css` gets a new block of rules (no comment marks it, as the rule says): it starts at the line `.ui{...}` and is appended right before the `@media print` rules. `ui.js` is new, loaded in `index.html` right after `<div class="bg" aria-hidden="true"></div>` and before the first slide script (`<script src="ui.js"></script>`). Nothing else in `index.html` or `deck.js` changes.

### 2.1 Tokens (append to the two theme blocks of `deck.css`)

```
:root{--fa:"IBM Plex Sans Arabic","IBM Plex Sans",sans-serif}
[data-theme="dark"]{--ui-bg:#0a0c10;--ui-panel:#151920;--ui-panel2:#1e2530;--ui-input:#0b0e13;--ui-line:#2a323e;--ui-line-hi:#3e4856;--ui-text:#f5f7fa;--ui-muted:#aab4c2;--ui-faint:#8792a2;--ui-mask:#000;--ui-red-bg:#221419;--ui-red-line:#552028;--ui-ink:#f5f7fa;--ui-on-ink:#0a0c10;--ui-well:rgba(255,255,255,.05);--ui-shadow:0 30px 70px rgba(0,0,0,.45)}
[data-theme="light"]{--ui-bg:#f4f5f8;--ui-panel:#ffffff;--ui-panel2:#eaedf2;--ui-input:#ffffff;--ui-line:#d7dce4;--ui-line-hi:#aeb6c3;--ui-text:#12151a;--ui-muted:#3d4553;--ui-faint:#59626f;--ui-mask:#12151a;--ui-red-bg:#fff0f1;--ui-red-line:#f0b9be;--ui-ink:#12151a;--ui-on-ink:#ffffff;--ui-well:rgba(18,21,26,.05);--ui-shadow:0 24px 60px rgba(18,21,26,.14)}
```

Add one `@font-face` for IBM Plex Sans Arabic, weight 600, `src:url("../../frontend/public/fonts/ibm-plex-sans-arabic-600-arabic.woff2")`, `unicode-range:U+0600-06FF,U+0750-077F,U+FB50-FDFF,U+FE70-FEFF`, next to the existing faces.

`--ui-faint` on `--ui-panel` is 6.4:1 dark and 5.9:1 light; `--ui-muted` higher. Never use lighter greys in a replica.

### 2.2 Classes (what each reproduces; sizes are defaults, slides may override within their own scope)

Base: `.ui{font-family:var(--fs);font-size:26px;line-height:1.35;color:var(--ui-text)}` `.ui .mono{...}` as the deck's mono. `.ui-sm{font-size:22px}` is the smallest text allowed.

**Frames**
- `.ui-browser` — the website window: `border-radius:20px`, `background:var(--ui-bg)`, 1 px `--ui-line` border, `--ui-shadow`. Children: `.ui-bar` (54 px; three `.lights` dots; `.ui-url` pill in mono 22 px, e.g. `127.0.0.1:3000`; a `.tagdemo` chip at the right) and `.ui-page` (the content area, `overflow:hidden`, dotted grid background like the product's `--bg-grid` at 28 px). `.ui-browser.full` is sized for a bare slide: `left:80px;top:96px;width:1760px;height:930px`.
- `.ui-nav` — the site header inside `.ui-page` (height 100 px): `.ui-logo` ("TrustLink" + `<b>TN</b>` red, Space Grotesk 700, 30 px) with a small red rounded chip `.ui-flag` (44×26, white dot, nothing else), `.ui-navpills` (pills: *Scanner* active with a red dot, *Livraison*, *Communautés*, *Comment on vérifie*; 24 px), `.ui-lang` (FR · ع · EN segmented, FR active), `.ui-theme` (a round button with the deck's `#i-theme` symbol), `.ui-btn.ghost` *Se connecter*, `.ui-btn.outline` *Créer un compte*.
- `.ui-phone` — the Android frame: `--pw` (default 300 px), aspect 750/1624, bezel `var(--bezel)` radius 15 % of width, padding 3.5 %; inside `.ui-screen` (`background:var(--ui-bg)`, overflow hidden, radius 12 %) with `.ui-status` (a 44 px status row: mono time `09:00` left, three tiny neutral bars right), the content, and `.ui-tabs` (bottom bar, 3 items: *Accueil* with a house path drawn inline, *Vérifier* with `#i-scan`, *Communautés* with `#i-users`; the active item red). Screenshots inside: `<img class="shot" data-shot="…">` works as today (`expandShots` adds the dark copy).
- `.ui-modal` — a dialog card (`--ui-panel`, radius 24, 1 px line, shadow) with `.ui-modal-h` (title 34 px Space Grotesk 600, close ×) and `.ui-modal-f` (buttons right-aligned).
- `.ui-win` — the claim window frame (same as modal, full-height, two columns 1.6fr / 1fr).

**Controls**
- `.ui-btn` — pill button 60 px tall, 26 px semibold: `.primary` red fill white text; `.ink` `--ui-ink` fill `--ui-on-ink` text; `.outline` 1 px `--ui-line-hi`; `.ghost` no border; `[disabled]` / `.off` muted fill `--ui-panel2` and `--ui-faint` text (the product's "not ready" look). `.ui-btn .li` for a symbol.
- `.ui-seg` — segmented control (*Je suis acheteur* | *Je suis une boutique*): a bordered pill, the active half with `--ui-panel2` fill and 600 weight.
- `.ui-scan` — the scan box: outer rounded field with a red 2 px border and a red glow (`0 0 0 6px rgba(231,0,19,.16)`), inside: `.ui-type` (mono 34 px, the typed value) with `.ui-caret` (2 px red bar, blink 1 s), `.ui-kbd` ×2 (`Ctrl` `+` `V`, mono 22 px bordered keys), and `.ui-btn.primary.scanbtn` *Scanner* with the `#i-scan`-like loupe (draw a 24 px loupe inline). Helper line under it `.ui-help` 22 px faint.
- `.ui-field` — a plain input (radius 16, 1 px line, mono text); `.ui-textarea` same, multi-line, with a `.ui-count` (`184 / 2000`) at the bottom right.
- `.ui-chip` — a bordered pill 22–24 px (`.ui-chip.on` ink fill; `.ui-chip.red` red text on `--ui-red-bg` with `--ui-red-line`). `.ui-chips` is the wrap.
- `.ui-kbd` — a key cap.
- `.ui-check` — a square checkbox 34 px with a tick path; `.ui-check.on` ink fill, white tick. Its label `.ui-check-l` (28 px semibold) and sub `.ui-check-s` (22 px mono).
- `.ui-cursor` — the fake pointer: a 36 px SVG arrow (white fill, red 2 px stroke, soft shadow), `position:absolute;z-index:6;pointer-events:none;transition:transform .65s var(--ease-io),opacity .3s`. `.ui-cursor.click` scales to .85 for 120 ms and emits a 40 px red ring (`ping` keyframe, existing). Hidden under reduced motion and in `.full`.

**Product pieces**
- `.ui-console` — *Console de scan*: a card with two red L-brackets (`::before` top-left, `::after` bottom-right, 26 px, 2 px red), header row (`.live` red dot + two faint dots, title 28 px semibold, mono clock `.ui-clock` at right), `.ui-rows` (each `.ui-row`: 44 px icon tile `.ico`, title 26 px semibold, text 22 px muted, separated by 1 px lines), `.ui-radar` (a 200 px circle: 1 px `--ui-line-hi` ring, crosshair, three 8 px dots of which one red, a red conic wedge `.ui-sweep` of 70° at `opacity:.35` that rotates 4 s linear only while the slide is `.current`; the label under it `.ui-radar-l` mono 22 px, text *EN ATTENTE* then *RAPPORT PRÊT*), `.ui-log` (mono 22 px lines appended one by one, each prefixed by a faint `›`; the first is `scan #0001 · 09:00:03`), and `.ui-try` (*Essayer :* + three chips *boutique signalée (démo)*, *sans signalement*, *un numéro*).
- `.ui-state` — a public-state chip with an icon: `[data-state="unverified"]` *Non vérifié* with `#i-clock`, `[data-state="final"]` *Revue finale* with `#i-spark`, `[data-state="verified"]` *Vérifié par un modérateur* with `#i-shield`. Bordered, 24 px; `.ui-state.hot` red border and red text (the one being discussed).
- `.ui-tier` — a tier chip (`data-tier="none|review|final|single|multiple|corroborated|disputed|resolved"`), 24 px semibold pill. All neutral (bordered); `.ui-tier.hot` is red fill with white text (how the product shows *Corroborés*). Never a colour per tier.
- `.ui-tierbar` — the product's eight-segment rule bar (8 flex segments 10 px tall, radius 5, `--ui-line`; the segment `.cur` red).
- `.ui-report` — the store report: `.ui-decide` row (*Vous décidez.* 30 px + `.ui-tier` + the rule sentence 26 px + *Fermer* underlined), `.ui-rule` card (eyebrow `RÈGLE` mono spaced 22 px + sentence 26 px + `.ui-tierbar`), `.ui-timeline` (eyebrow `CHRONOLOGIE`; rows: mono month 24 px left, text 26 px right), `.ui-tiles` (4 tiles: big number 54 px Space Grotesk 600 + label 24 px), `.ui-rows2` (claim rows: title 28 px semibold, *Vérifié par un modérateur* 22 px faint, right: mono month + *compte et type seulement* or *Voir le litige ›*), `.ui-sumchips` (the chips `1 × Produit différent` …).
- `.ui-store` — a store identity line: `.ui-avatar` (56 px rounded square with initials, e.g. `MS`), name 28 px semibold, a shield `#i-shield` in red for *Vérifiée*, platform and handle in mono 22 px.
- `.ui-dispute` — the public thread: `.ui-topbar` (`.ui-store` compact, the title 30 px, right: `.ui-chip` *Décision rendue*, five short dashes `.ui-dashes` and *Terminé*), `.ui-stateband` (`.ui-state` + mono date, right: *Vue publique* with `#i-eye`), `.ui-legend` (*Acheteur* — solid rail, *Boutique* — dashed rail, *Vérification et modération* — dotted; neutrals only; right: `2 entrées · 3 preuves` mono), the thread rail (2 px `--ui-line` vertical line at x 40 px with 56 px avatar circles on it), `.ui-entry` (avatar, name 28 px semibold, mono time 22 px, meta 22 px faint like *numéro vérifié · membre depuis 2026*, right *Traduire*), `.ui-title` (38 px Space Grotesk 600), `.ui-facts` (a 4-cell strip: `TYPE` / `MONTANT` / `COMMANDE` / `LITIGE` mono eyebrows 22 px + mono values 26 px), `.ui-text` (26 px, may contain `.ui-mask`), `.ui-proofs` (eyebrow `PREUVES · P1 À P2`, right *cliquer pour ouvrir*; tiles `.ui-proof` 240×160: a flat grey `--ui-panel2` block with the `P1` badge top-left, a `masqué` badge with `#i-eye` crossed bottom-right, a caption *Photo de l'article*), `.ui-sep` (a labelled rule: `VÉRIFICATION ……… avant toute publication`, `TOUR 1 ……… par partie : une réponse, puis un ajout possible`), `.ui-verif` (a 56 px circle with a tick on the rail + *Vérifiée par un modérateur.* 26 px + mono time), `.ui-reply` (an entry with the chip *Réponse*).
- `.ui-mask` — a redaction: `display:inline-block;color:transparent;background:var(--ui-mask);border-radius:8px;padding:0 .3em;min-width:5.5em;vertical-align:-.1em`. The span holds the real masked words as text so widths are right, but they are never visible. Animation: `.ui-mask::before` is the box; `.ui-mask:not(.is-on)` shows the text in `--ui-text` with a 1 px dashed `--ui-red-line` underline (the claim window's *Sera masqué au public* look); `.ui-mask.is-on` grows the box from the left in 450 ms (`transform-origin:left;transform:scaleX(0→1)`) while the text fades to transparent. `.at-end .ui-mask` is forced on. Variant `.ui-mask.hatch` for the claim window's preview (diagonal hatch, `repeating-linear-gradient(135deg,var(--ui-mask) 0 6px,transparent 6px 10px)`).
- `.ui-claim` — the claim window: header (`.ui-plus` 56 px red circle with a white +, *Déposer une réclamation* 32 px, *à propos de Chic Store* 24 px muted, × at right), `.ui-sec` (a section card with a 44 px `.ui-tick` circle: neutral ring, `.on` ink fill white tick; title 30 px *Qui* / *Ce qui s'est passé* / *Les preuves*), `.ui-kinds` (three chips *Une boutique* (on) · *Un numéro ou un portefeuille* · *Une société de livraison*), the `.ui-field` with the store link and the `.ui-btn.outline` *Valider*, `.ui-found` (the store line *Chic Store · Elle pourra répondre avec ses preuves* with a tick), `.ui-textarea`, `.ui-willmask` (*Sera masqué au public :* + a dashed red mono box `55 123 456`), the title field, `.ui-preview` (eyebrow `APERÇU PUBLIC · LA CARTE DU LITIGE` + *en direct*; a dashed card with *Chic Store*, `.ui-state[data-state="unverified"]`, *Acheteur*, the title, `MONTANT 71 DT` / `DATE 13 oct. 2026`, the text with a `.ui-mask.hatch`, *1 preuve · publique seulement en copie masquée*, *En attente de réponse · ne compte pas encore dans le niveau*), `.ui-checklist` (eyebrow `AVANT L'ENVOI · 7 SUR 8`; 8 lines with a tick glyph: *La cible est reconnue, Un titre et un récit, La date de l'incident, Des faits, pas d'étiquette, Les preuves requises, Au moins une photo ou une capture, Infos personnelles masquées, Qui verra quoi : compris*), `.ui-footer` (a 10-dash progress, *7 sur 8 prêts*, the sentence *Un modérateur vérifiera le masquage d'abord. Vos preuves originales restent privées.*, `.ui-kbd` `Ctrl ↵`, `.ui-btn.primary` *Envoyer la réclamation →*).
- `.ui-chat` — a conversation: `.ui-chat-h` (eyebrow `QUESTION SUR UN PRODUIT` 22 px mono, product title 30 px, *avec Mode Sfax* + chip *Vérifiée*, a price tag `.ui-price` ink pill `110 DT`), a dotted date rule `DIMANCHE 18 OCTOBRE`, `.ui-bubble.me` (ink fill, white text, right) and `.ui-bubble.them` (panel fill, left, with a 4 px left rule), `.ui-time` (mono 22 px, *14:55 · vu*), `.ui-warncard` (a dashed 1.5 px `--ui-line-hi` card with a red `#i-shield`: bold line 26 px + text 24 px; the product uses amber here; the deck uses neutral + red icon), `.ui-compose` (a photo button, `.ui-field` with placeholder *Votre question sur ce produit…*, `.ui-btn` *Envoyer*, and the line *Pas de paiement à l'avance, pas de numéro : tout se règle à la livraison.*).
- `.ui-composer` — the community composer: the top row (a select and a segmented *Question · Discussion · Litige*), the *Vous publiez en tant que* line, a title `.ui-field`, a `.ui-textarea`, the refusal line `.ui-refusal` (red text 26 px with `#i-warn`, the refused word wrapped in `.ui-badword`: dashed red box, red 600 weight; the link part underlined), the toolbar row (`.ui-chip`s and `.ui-kbd`), `.ui-btn.off` *Poser la question*, and two faint foot lines.
- `.ui-offline` — the band *Hors ligne · données du 20/10 à 04:55* / *Les actions reviennent avec le réseau.*: `--ui-well` fill, 1.5 px `--ui-line-hi` border, a red `#i-clock`. (Product colour is amber; the deck keeps it neutral.)
- `.ui-watermark` — an absolutely positioned layer that repeats `0A3A3435 · @chic.shop` in mono 22 px at `opacity:.18`, rotated −18°, behind a `.ui-report`. (Exact product text.)
- `.ui-toast` — a small mono chip that pops bottom-right of its frame: `.ui-toast.err` red border, e.g. `422 · confirm_target`.
- `.ui-ocr` — a dashed red 2 px box drawn around a word inside a bubble (`.ui-ocr.on` draws itself with `stroke-dashoffset`), with a mono tag above (`@montres.sousse`, `45 DT`).
- `.ui-list` — the product's facts list (*Vos données, pour cette commande*): rows of mono time + text + who.
- `.ui-pagecard` — a mini platform page card (for slide 3): a 20 px platform word in mono (`Facebook`, `Instagram`, `TikTok`, `Tayara`), an avatar, a handle in mono 24 px, a row of three grey product squares.
- `.ui-label` — a parcel label (for slide 3): mono rows `EXPÉDITEUR +216 •• ••• •02`, `DESTINATAIRE +216 •• ••• •07`, `PAIEMENT À LA LIVRAISON`, a barcode drawn with repeating-linear-gradient.
- `.ui-post` — a group post card (slide 2): avatar, *Groupe · invented*, the text, no counts.
- `.ui-note` — a notes-app list (slide 2): title *Liste partagée entre vendeurs*, mono rows.

**Helpers**
- `.ui-eyebrow` — the product's spaced mono label (`letter-spacing:.14em;text-transform:uppercase;font-size:22px;color:var(--ui-faint)`), e.g. `CHRONOLOGIE`, `RÈGLE`, `SIGNALEMENTS`.
- `.ui-type` — a typed text element: full text in the DOM; `data-text` set by `TLUI.type` on first use.
- `.ui-live` — anything that loops only while `.current` (`.slide:not(.current) .ui-live, .full .ui-live{animation-play-state:paused}`).
- `.ui-dim` — `opacity:.35` with a .5 s transition, for the parts of a replica that are not the point now (`[data-at] .ui-dim` rules per slide).

### 2.3 `ui.js` — the five helpers (global `window.TLUI`)

All helpers are safe under reduced motion (they jump to the end) and are cancellable through a token the sequencer owns.

```
TLUI.type(el, opts)            el has data-text (or its textContent is taken as the text); shows chars one by one at opts.cps (default 22), optional opts.caret (adds .ui-caret after el), opts.delay ms; returns a Promise; when opts.reduce the full text is set at once
TLUI.log(el, lines, opts)      appends <span> lines to a .ui-log one every opts.every ms (default 520); Promise
TLUI.mask(el, opts)            adds .is-on to one .ui-mask (or each, staggered 160 ms, when el is a list); Promise
TLUI.count(el, to, opts)       counts a replica tile from 0 to `to` in opts.ms (default 900), same easing as deck.js count(); Promise
TLUI.cursor(slide)             returns {to(target, ms), click(target), hide(), show()} and creates one .ui-cursor in the slide on first use; target is an element or {x,y} in stage px; to() resolves after the move; click() moves then pulses
TLUI.seq(slide, phases)        the sequencer, see below
```

**The sequencer** binds `tl:step`, `tl:final` and `tl:leave` on the slide. `phases` is an array indexed from 1; each phase is `{play: async (ctx) => {…}, settle: (on) => {…}}` where `settle(true)` puts the phase's DOM in its final state at once and `settle(false)` resets it to before the phase. Behaviour:

- On `tl:step` with `entered` and `step === 0`: run `settle(false)` for every phase in reverse order (the start state), hide the cursor.
- On `tl:step` with `mode === "forward"` to step `s`: queue phase `s`; a phase starts only when all lower phases have finished (played or settled); `ctx.alive()` is false once a newer navigation happened, and every `await` inside `play` checks it; when `detail.reduce`, `settle(true)` instead of `play`.
- On `tl:step` with any other mode (`backward`, `instant`, `enter`, `back`) to step `s`: cancel what runs, `settle(true)` for phases ≤ s, `settle(false)` for phases > s.
- On `tl:final`: cancel, `settle(true)` for all.
- On `tl:leave`: cancel, `settle(true)` for all (the authored final state), hide the cursor.

Each phase's final state must also be reachable by CSS from `[data-step="s"].on` or `[data-at]`, so the DOM clone in the overview is right without `ui.js`.

### 2.4 Acceptance for the foundation

- `node engine/check.mjs . --theme all` exits 0 before any slide is touched (the kit adds no DOM by itself).
- A scratch page in the scratchpad that renders every kit class in both themes, checked by eye at 1920×1080 and in the two contrast ratios above.
- `.ui-browser.full`, `.ui-phone` at `--pw:300px`, `.ui-console`, `.ui-report`, `.ui-dispute`, `.ui-claim`, `.ui-modal`, `.ui-chat`, `.ui-composer` each fit their stated size without `scrollWidth > clientWidth` (the checker's "clipped content").

---

## 3. THE INTRO — slides 1 to 5, built as the product

### Slide 01 · `01-title.js` · Title · part 0 · 45 s · `data-chrome="bare"`

**Message.** TrustLinkTN is a real system you can type into, and here is who built it.

**Layout (stage px).**
- Deck line, mono 22 px faint, y 52: left `Final-year project defence · Evidence-backed reporting for Tunisian online commerce`, right `Ghazi Slema · Esprit School of Business`. (The chrome is bare, so the deck's own corners are empty; this line takes their place.)
- `.ui-browser.full` at left 80, top 96, 1760×930. Bar: `127.0.0.1:3000`, chip *website*.
- Inside `.ui-page` (origin at the page's top-left):
  - `.ui-nav` y 0–100, exactly the product's header (section 2.2).
  - Hero column x 60 → 980: y 150 `.ui-eyebrow` with a red `.live` dot: `EN DIRECT · FACEBOOK` where the platform word cycles *FACEBOOK → INSTAGRAM → TIKTOK → TAYARA* every 1.6 s with the deck's `decode` scramble (`.ui-live`; static *FACEBOOK* under reduced motion and in `.full`); y 200 two h1 lines, Space Grotesk 700, 96 px, −.035em: `Vérifiez avant de payer.` / `Vérifiez avant d'expédier.` with a 7 px red underline under *payer* and *expédier* drawn left→right (`scaleX`, 700 ms, 250 ms apart); y 430 the Derja stamp: `ثبّت قبل ما تحصل` in IBM Plex Sans Arabic 600, 40 px, red, inside a 3 px red rounded frame rotated −3°, then `Thabet 9bal ma tohsel.` 28 px muted; y 520 `.ui-seg` *Je suis acheteur* | *Je suis une boutique*; y 600 `.ui-scan` 960×104 with the empty `.ui-type` + caret, `Ctrl + V`, *Scanner*; y 724 `.ui-help` *Boutiques : sans inscription · Numéros : compte vérifié par code SMS*; y 790 the two product lines 24 px: *Scanner une boutique : gratuit, sans compte. Un compte (30 s) sert à vérifier un numéro, signaler avec preuves et suivre vos commandes.* then *Créer un compte →* red-underlined.
  - `.ui-console` x 1040 → 1500 (460 wide), y 150 → 760: header *Console de scan* + clock; the four product rows (*Signalements vérifiés* / *Identité liée* / *Photos réutilisées* / *Réponses et résolutions* with their exact texts, section fr.json `console.checks.buyer.*`); `.ui-radar` 180 px at the right of the rows, label *EN ATTENTE*; `.ui-log` (empty at start, 4 lines at the end); `.ui-try` at the bottom.
- `.ui-phone` `--pw:300px` at stage x 1560, y 420 (bottom 1026), z above the browser, a soft shadow to the left. Screen = the app's *Accueil*, rebuilt: title *Accueil* + the round logo + globe + *Se connecter*; tabs *Litiges* (red underline) · *Communautés* · *Marché*; a search field with the loupe and the placeholder *Boutique, numéro, produit* + a *Coller* pill; the `.ui-btn.off` *Vérifier*; the info line *Boutiques : Facebook, Instagram, TikTok, Tayara · Numér…*; *Essayer : une boutique · un numéro · un produit*; `BOUTIQUES VÉRIFIÉES` … *Tout voir ›* with chips `@chic.store.demo` `@mode.sfax.demo`; *Litiges publics · les plus récents* `12 litiges`; the `.ui-tabs`.
- The console's clock shows the real local time (`HH:MM:SS`, updated each second while `.current`; frozen at `09:00:00` under reduced motion and in `.full`).

**Words of the deck on this slide** (besides the product's): the deck line, and the credits inside the console (see phase 2).

**Builds: `data-step` max = 2, timeline owned by `TLUI.seq`.**

- *Enter (step 0):* browser frame 0 → 400 ms; nav 300; hero lines rise 500 and 650; underlines 900 and 1150; stamp pops 1300 (scale .9 → 1, rotate from 0 to −3°); seg + scan box 1500; console 1700 (brackets draw in, rows rise); phone slides up from y +80 at 1900. Start state of the live parts: `.ui-type` empty, console status *EN ATTENTE*, log empty, rows = product rows, phone search empty, *Vérifier* off.
- *Phase 1 (≈4.5 s), "the title is typed":* the cursor appears at (1500, 760) and glides to the scan input (900 ms) → click → the caret shows → `TLUI.type` writes `TrustLinkTN` (mono 34 px, 22 cps) → 350 ms later the phone's search field types the same text and its *Vérifier* button turns `.ink` → the cursor glides to *Scanner* (600 ms), the button brightens (hover), click (the button scales .97 and back) → console: the status dot pulses, `.ui-radar-l` reads *ANALYSE* (product word `console.status.analysing`), the first log line appears: `scan #0001 · <the clock's time>`.
  `settle(true)`: text typed in both devices, button ink, first log line present, cursor hidden.
- *Phase 2 (≈3.5 s), "the console answers with the credits":* `TLUI.log` adds the product's four step lines, 520 ms apart: `Plateforme et identifiant reconnus` · `Identité résolue : numéros liés, anciens noms` · `IA : preuves lues, photos comparées` · `Rapport prêt`; the radar wedge turns twice and the three dots light one by one; then the four product rows crossfade (300 ms, staggered 90 ms) into four **credit rows** of the same shape (icon tile, label, value): `#i-users` · `PRÉSENTÉ PAR` · **Ghazi Slema** · *Bachelor's degree in Business Information Systems*; `#i-book` · `SCHOOL` · **Esprit School of Business** · *Final-year project defence*; `#i-store` · `HOST COMPANY` · **[Company]** · *Supervisors [Name] and [Name]*; `#i-clock` · `ACADEMIC YEAR` · **[2026/2027]** (placeholders in `.ph`); the radar label becomes *RAPPORT PRÊT*; finally the typed `TrustLinkTN` in the scan box gets its `TN` wrapped red (`<b>`), and this element carries `data-vt="brand"` so the next press flies it into the deck's watermark.
  `settle(true)`: four log lines, credit rows, label *RAPPORT PRÊT*, red TN.

**Wow.** The jury thinks they are looking at the website; then the title of the talk is typed into its scan box, the phone types it too, and the scan console "scans the student": the credits come back as a report. On the press to slide 2 the typed name lifts off and becomes the logo in the corner.

**Reduced motion.** Everything in its final state at once; no cursor, no cycling platform word, clock frozen.

**Notes (presenter).** *Good morning. My name is Ghazi Slema. I will present TrustLinkTN, my final-year project for the Bachelor's degree in Business Information Systems at Esprit School of Business, carried out at [Company] with my supervisors [Name] and [Name]. What you see is the real landing page of the platform, rebuilt here, with the Android app beside it. TrustLinkTN is a platform for online shopping in Tunisia: a buyer checks a store before paying, a store checks a buyer before shipping, with evidence instead of rumours. The scan box you see is the first thing anyone uses, without an account. We will come back to it.*

---

### Slide 02 · `02-two-stories.js` · Two stories · part 0 · 60 s

**Message.** One sale, two risks, and no shared record between them.

**Template.** T2. h2: `One sale, two risks, no shared record.` (keep the pen underline under *no shared record*).

**Stage object.** Two phones facing an empty record.
- Left `.ui-phone` `--pw:330px` at x 160, y 300: Amira's phone. Screen: a `.ui-chat` titled *Instagram · page trouvée hier* with a chip *chat inventé · démo*; bubbles in order: me `Bonjour, la robe existe en taille M ?` (14:52), them `Oui, dispo. Paiement au livreur, à la porte.` (15:55); a system line `Jeudi · colis reçu`; a `.ui-proof`-like tile without image, caption `Robe reçue ≠ photo de la page`; then a `.ui-post` *Groupe · avis achats (inventé)* with the text `Quelqu'un a commandé chez cette page ? J'ai reçu une autre robe que celle de la photo.` and under it two mono lines in faint: `aucune preuve vérifiée` · `aucune réponse de la page`.
- Right `.ui-phone` `--pw:330px` at x 1430, y 300: Chic Store's phone. Screen: an order card *Sac cuir camel · nouvelle cliente* with a 3-row status rail: `Expédié · ColisExpress` ✓ → `Refusé à la porte` → `Livraison + retour : payés par la boutique`; then a `.ui-note` *Liste partagée entre vendeurs* with three mono rows `+216 •• ••• •31 · colis refusé · dit par un vendeur`, `+216 •• ••• •58 · injoignable · dit par un vendeur`, `+216 •• ••• •12 · retour vide · dit par un vendeur`.
- Centre x 560 → 1360, y 380 → 820: a dashed `.ghostcard` 800×440 titled with `.ui-eyebrow` `HISTORIQUE PARTAGÉ ET VÉRIFIÉ`, empty, with one word in the middle at 54 px Space Grotesk 500: `none` (English, the deck's word) — on step 3 it is crossed by a red pen loop (`data-pen="loop"`). Under each phone a caption `.lab`: left `Amira · the buyer · demo persona`, right `Chic Store · the store · demo persona`.

**Words of the deck (≤ 15):** the two captions and the close: `Both sides decide before every sale, with no shared, checked history.` (keep; the red half is *with no shared, checked history*).

**Builds.** Step 1 (`data-step="1"` on the left phone + its caption): the chat plays with `TLUI.seq` (bubble, bubble, system line, tile, post, two faint lines; 450 ms apart). Step 2 (right phone): the status rail ticks row by row, then the list rows appear. Step 3: the centre card's `none` and the red loop; the close line.

**Wow.** The two sides are literally looking at each other across an empty box.

**Notes.** Keep the current notes unchanged.

---

### Slide 03 · `03-context.js` · Context · part 0 · 55 s

**Message.** Four shop windows, one chat, cash at the door, and nothing ties the identifiers together.

**Template.** T2. h2 unchanged: `Four shop windows, one chat, cash at the door.`

**Stage object.** The journey, as the product sees it (y 300 → 620, four stations with `.farrow` arrows between, 1680 wide):
1. `.ui-pagecard` ×4 fanned (−6°, −2°, 2°, 6°) in a 380 px stack: *Facebook* `facebook.com/mode.sfax.demo`, *Instagram* `instagram.com/chic.store.demo`, *TikTok* `tiktok.com/@bestdeals.tn.demo`, *Tayara* `annonce`. Caption `01 · Shop window`.
2. A mini `.ui-chat` (two bubbles: `Commande : robe M, Sfax` / `OK, 2-3 jours, paiement à la livraison`). Caption `02 · Order`.
3. `.ui-label` (the parcel label). Caption `03 · Delivery`.
4. A `.ui-note`-like card *La société de livraison reverse plus tard* with `#i-cash`. Caption `04 · Payback`.
Under it (y 650 → 720), the **weak identifiers** line as a live strip: on the TikTok card the handle decodes `@bestdeals.demo → @bestdeals.tn.demo`; between station 2 and 3 a mono pair `chat +216 •• ••• •01` `≠` `colis +216 •• ••• •02` with a dashed red wire that draws and **breaks** (a 40 px gap opens in the middle, `stroke-dasharray` animated). Caption 28 px: `Nothing ties them together: a seller's history does not follow it.`
Bottom (y 760 → 940): the three `.risk` panels of today, each with its three bullets cut to ≤ 6 words: *For the buyer:* `Product differs from the photos` · `A deposit never arrives` · `Photos taken from another store`; *For the store:* `Parcel refused, buyer silent` · `It pays delivery and return` · `A different or empty item back`; *With the delivery:* `Cash not paid back` · `Parcel lost, damaged, opened` · `Marked refused without a call`. Footer mono unchanged: `In the system: 7 claim types between buyers and stores, 10 about delivery, rows of a lookup table`.

**Builds.** Step 1: the four stations rise left to right. Step 2: the rename decodes, the `≠` pair appears, the wire draws then breaks. Step 3: the three risk panels and the footer.

**Wow.** A link that literally breaks on screen.

**Notes.** Keep the current notes unchanged.

---

### Slide 04 · `04-existing-practices.js` · Existing practices · part 0 · 45 s

**Message.** What exists answers part of the need; TrustLinkTN meets all eleven criteria together.

**Template.** T2, the matrix stays (it is already visual). Changes: thead heights unchanged; the five columns' dots fill column by column (existing `--cdl`), then the TrustLinkTN column; add at the bottom-right of the column a counter `11 / 11` (`data-fx="count" data-to="11"`, mono 28 px red) that counts while the column fills; the red `.mx-hl` frame stays. The close line is cut to: `The tools that protect people publish nothing. The tools that publish expose people.` (red half: the second sentence).

**Builds.** Step 1 four columns, step 2 the TrustLinkTN column + frame + counter, step 3 the close.

**Notes.** Keep the current notes unchanged.

---

### Slide 05 · `05-problem-statement.js` · Problem statement · part 0 · 50 s

**Message.** One question, three technical questions, each shown as the thing the product does with it.

**Template.** T2. The question h2 stays as today (underlined *reliable record*), 58 px. The rule line `Three technical questions`. Three `.qc` cards 420 px tall, each now a **mini replica** instead of an abstract SVG:
- Q1 · Read: a `.ui-bubble.them` with the Arabizi text `ba3athli flouss 9bal, w flws ma rja3ouch` (invented, demo); under it three `.ui-chip` `flouss` `flws` `9bal` that decode (`data-fx="decode"`) into `flous` `flous` `qbal`; line 28 px: `Read Derja, Arabizi and French, **without letting an AI decide.**`
- Q2 · Score: five `.ui-rows2`-style mini rows (`signalement · examiné`), the 2nd–4th wrapped in a dashed red hull labelled `linked`; three `.ui-chip` outputs `group A` `group B` `group C`; line: `A score that linked accounts **cannot push up.**`
- Q3 · Protect: a `.ui-field` with `+216 22 123 456` typed, then three chips `hmac 9f2c…` `aes k2:Qx…` `hint ••456`; line: `Numbers matched **without being readable.**`

**Builds.** Step 1, 2, 3 = the three cards (each plays its own 1.2 s micro-sequence through `TLUI.seq`: type/decode/chips).

**Notes.** Keep the current notes unchanged.

---

## 4. SLIDES 6 – 40

Format for each: file · label · part · time · **message** · template and stage object · **words on the slide** (exact; everything else goes to the notes) · builds · wow · notes · kit.

### 06 · `06-the-solution.js` · The solution · part 1 · 45 s
- **Message.** Reports become claims with evidence, handled as dispute threads with a right of reply, shown as facts.
- **T1.** Left: the statement h2 as today (three pen words). Right (x 1060 → 1800, y 150 → 660): **one object that morphs four times** in place, each form a kit replica at 640 px wide: (a) a `.ui-post` *Groupe · inventé* `J'ai payé 71 DT par D17 et le colis n'est jamais arrivé.` with the faint `aucune preuve vérifiée`; (b) the claim card exactly as the claim window's own public preview shows it (`c3-claim-window.png`): `.ui-store` Chic Store, `.ui-state[unverified]`, *Acheteur*, title `Payé 71 DT par D17, colis jamais reçu`, `.ui-facts` (MONTANT *71 DT* · DATE *13 oct. 2026*), one `.ui-proof` `P1 · masqué`, the line *1 preuve · publique seulement en copie masquée*; (c) a thread: the same card + `.ui-sep` TOUR 1 + `.ui-reply` *Chic Store · Réponse* `Voici le suivi et la photo d'envoi.` with the chip `preuve jointe · suivi + photo` (exact product text, `journey.demo.replyChip`); (d) a `.ui-rows2` row `Payé, rien reçu · Vérifié par un modérateur · oct. 2026 · résolu : remboursé` (type and outcome are the product's own words, `console.claimTypes.paid_not_received`, `console.outcomes.refunded`) and the sum chip `1 × Payé, rien reçu`. Crossfade 400 ms with a 1 % scale.
- Bottom: the three `.use` panels, words cut: `01 · Before paying` **Check a store** `A link. Facts only, no account.` / `02 · Before shipping` **Check a buyer** `A verified store, a full number, a private report.` / `03 · When reported` **Answer with proof** `Same thread, own evidence, before a deadline.`
- **Builds.** Step 1 morph a→b + use 01; step 2 b→c + use 02; step 3 c→d + use 03.
- **Wow.** A rumour turns into a fact row in three presses.
- **Notes.** Keep the current notes; replace the last sentence by: *On the right, a post without proof becomes a claim with evidence, then a thread with the store's answer, and finally one fact row in the store's report.*
- **Kit.** `.ui-post .ui-store .ui-state .ui-facts .ui-proof .ui-sep .ui-reply .ui-rows2 .ui-chip`.

### 07 · `07-eight-rules.js` · Eight rules · part 1 · 50 s
- **Message.** Eight rules, each enforced in the code.
- **T2.** Eight `.rl` cards 300 px tall (keep), each now: `R#` + icon, the rule in ≤ 4 words (30 px), a **mini interface proof** (120 px tall, `.ui-live`) and the mono `.by` tag unchanged:
  - R1 **Evidence is mandatory** — a claim footer: `.ui-btn.primary.off` *Envoyer la réclamation* that turns live when a `.ui-proof` tile `P1` pops in (loop 3 s). `claim_min_photos`.
  - R2 **Facts, never labels** — one `.ui-composer` line: *Pas de numéro ni d'étiquette ici :* **na9ab** (`.ui-badword`) and the `.ui-btn.off` *Poser la question*. `label_words`.
  - R3 **Controlled threads** — an entry with a `#i-lock` and `immuable`, a turn chip `Réponse 1/3 · 10 j`. `PostgreSQL triggers`.
  - R4 **Public vs private** — two chips: `#i-eye` *boutique · litige public* and `#i-lock` *personne · consultation seulement*. `public_disputes`.
  - R5 **The AI assists** — two `.ui-btn` *Confirmer* / *Retirer* with a `.ui-state[final]` and `poids 0`. `router risk levels`.
  - R6 **Two-sided** — `.ui-btn` *Vérifier cet acheteur* locked behind a chip *Vérifiée*. `has_verified_store`.
  - R7 **Protected data** — `+216 •• ••• 456` → `hmac 9f2c…` (decode). `evidence visibility`.
  - R8 **An internal score** — a `.ui-tier.hot` *Corroborés* next to a crossed `S = ••`. `a test on every route`.
- **Builds.** Step 1 cards R1–R4, step 2 R5–R8 (as today).
- **Notes.** Keep unchanged.

### 08 · `08-the-life-of-a-claim.js` · The life of a claim · part 1 · 60 s
- **Message.** From a photo to a fact: a claim travels, and only a person makes it count.
- **T2.** Keep the branching wire layout and coordinates exactly (ghost cards, nodes, lane, weight rail). Change the nodes' content into kit states: 01 `Claim filed` card with `#i-lock` *private* and a `.ui-proof` `P1`; 02 `Proof checks` with four chips that tick in order (`cible ✓` `date ✓` `montant ✓` `fichier jamais réutilisé ✓`, product-like words); 03a `.ui-state[unverified]` **Non vérifié** `weight 0`; 03b `.ui-state[final]` **Revue finale** `weight 0 · never after Non vérifié`; 04 `.ui-state[verified]` **Vérifié par un modérateur** `counts in the score`; lane: `Answers with proof · 3 turns, 10 days each` / `A fact, not a verdict · “resolved: refunded”` / `Appeal · once, within 7 days, another moderator`.
- A **travelling token**: a 36 px card icon (`#i-doc` on a `--ui-panel` square) rides the comet path from node to node; at each node its tiny state chip swaps.
- `.who` bands kept, words cut: `Private · the reporter and staff` / `Public · masked copies; originals stay private`.
- **Builds.** Steps 1–6 as today.
- **Wow.** The same card is seen changing state as it moves; the rail under it shows weight 0 until the shield.
- **Notes.** Keep unchanged.

### 09 · `09-a-public-dispute.js` · A public dispute · part 1 · 45 s
- **Message.** A public dispute shows facts, not a verdict; the people stay private.
- **T1.** Left `.pcol` (720 px): h2 unchanged; three callouts cut: `1 The state describes the evidence` `Never a label on the store.` / `2 People are masked` `The buyer is “Acheteur”. Originals stay private.` / `3 The store answers with proof` `Same thread, turn by turn.` Close: `Facts about the store are public. **The people stay private.**`
- Right: a **live `.ui-dispute`** 880×846 at x 920, y 136 (where the screenshot device was), no image. Content, exactly from the real page: topbar `MS` *Mode Sfax* red shield · *Taille différente de la commande* · chip *Décision rendue* · dashes · *Terminé*; state band `.ui-state[verified]` *Vérifié par un modérateur* · `Décision du jeu. 15 oct., 03:26.` · *Vue publique*; store line *Mode Sfax · Facebook* `facebook.com/mode.sfax.demo · ouvert il y a 28 j` · *Rapport de la boutique ›*; legend `2 entrées · 3 preuves`; entry: avatar `#i-users`-like person glyph, **Acheteur** `21/09 08:26` *numéro vérifié · membre depuis 2026*; `.ui-title` *Taille différente de la commande*; `.ui-facts` TYPE *Mauvaise taille, couleur ou modèle* · MONTANT *65.000 TND* · COMMANDE *20/09/2026* · LITIGE *TL-2026-0626*; `.ui-text`: `Commandit robe taille L, el commande b esmi <mask fixed>. Jatni taille M. El livreur 3ayatli men <mask live>55 123 456</mask> 9bal ma ywassel w 9alli el colis 7addretou el page.`; `.ui-proofs` P1 *Photo de l'article* · P2 *Conversation*, both `masqué`; `.ui-sep` VÉRIFICATION; `.ui-verif` *Vérifiée par un modérateur.* `21/09 13:26`; `.ui-sep` TOUR 1; `.ui-reply` `MS` **Mode Sfax** chip *Réponse* `01/10 02:06`: `Le colis, livré au <mask fixed>, contenait bien la taille L (bon de livraison et photo au départ).`
  Two kinds of mask here: a **fixed** mask (`.ui-mask.is-on` from the start, a black box of 9 em and 11 em, as on the real page: the name and the address are never shown, not even as placeholders, since no demo value is known for them) and one **live** mask on the number `55 123 456`, which is the demo's own example number from the claim window (*Sera masqué au public : 55 123 456*), so it may be visible before it is masked.
- **Builds.** Enter: the thread rises; the fixed masks are on; the live mask is **off** (the number visible with the dashed red underline, the claim window's *Sera masqué au public* look). Step 1: the state chip gets `.hot`, the rest `.ui-dim`. Step 2: `TLUI.mask` closes the live mask; the buyer line **Acheteur** gets a red pen loop; the proof tiles' `masqué` badges pop (scale .8 → 1). Step 3: the reply entry types its sentence (`TLUI.type`, 30 cps; its fixed mask is part of the typed flow: the box appears at its place when the typing reaches it); chip *Réponse* `.hot`. Step 4: close line; dim off.
- **Wow.** A number disappears under a black box in front of the jury; the page is the real one, not a picture.
- **Reduced / final:** every mask on, reply typed.
- **Notes.** *Here is a real page of the demo, rebuilt, with an invented store, Mode Sfax. First, the band at the top: the state describes the evidence, here Vérifié par un modérateur. It is never a label on the store. Second, the buyer is only “Acheteur”. Names, numbers and addresses are masked, and the photos are copies whose masking a moderator confirmed. The originals stay private. Third, the store answers in the same thread, with its own proof. So the facts about the store are public, and the people stay private.*
- **Kit.** everything under `.ui-dispute`, `.ui-mask`, `TLUI.type/mask/seq`.

### 10 · `10-a-person-decides.js` · A person decides · part 1 · 50 s
- **Message.** A person decides, on what the evidence shows, and the API refuses otherwise.
- **T1.** Left `.pcol`: h2 unchanged; callouts cut: `1 The target must be in the evidence` `Without the tick, the API refuses.` / `2 Every decision has a reason` `A change goes through an appeal.` / `3 Masks are checked before publishing` `Solid boxes, no metadata. The original never changes.`
- Right: `.ui-modal` 700×760 at x 900, y 150: *Approuver la réclamation*, the sentence *Vérifiez que la cible signalée apparaît dans les preuves avant d'approuver.*, the `.ui-check` block: label *La cible signalée apparaît dans les preuves*, mono `facebook: @electro.bizerte.demo`, sub *Les vérifications ne l'ont pas trouvée : regardez chaque preuve avant de cocher.*; *Classer en même temps (facultatif)* select *Garder le type actuel*; *Note interne* `FACULTATIF` with chips *Cible vue* · *Dossier complet* and the textarea placeholder *Choisissez une raison prête puis modifiez-la, ou écrivez la vôtre.* `0/2000`; the grey info box *Ce qui change : la réclamation devient publique en faits revus, les deux parties sont prévenues, la partie signalée peut ouvrir la réclamation et ses preuves, le délai de réponse commence.* and in red text *Cette décision ne s'annule pas ici : un changement passe par un recours.*; footer *Annuler* · `.ui-btn.primary` *Approuver*.
- Inset (step 3) `.device.inset`-sized card 520×520 at x 1280, y 470, bar *Preuves à masquer*: a replica of the real masking page (`c3-mod-evidence.png`): the eyebrow `3 ZONES · 3 À DÉCIDER` with a red dot, the key hints `N zone suivante · C Masquer · X Laisser visible` in `.ui-kbd`, then a mini chat replica of the demo screenshot (header `bijoux.lina.demo · en ligne`, bubbles `Bonjour, le bracelet doré est dispo ?` / `Oui 39 DT, plaqué or, ne noircit pas` / `Mon numéro : 26 510 105` / `Envoyé, paiement à la livraison` / `WhatsApp : 58 730 412`, neutral bubbles, no green), two dashed red `.ui-ocr` boxes tagged *Numéro* over `Mon numéro : 26 510 105` and `WhatsApp : 58 730 412`; at the bottom `.ui-btn.primary` *Publier la copie masquée* with the `.ui-kbd` `P`. On step 3 the two boxes fill solid (`--ui-mask`, 300 ms stagger) and the button gets a red ring; under the card, mono `copie publique · boîtes pleines · sans métadonnées`.
- **Builds.** Enter: modal with the checkbox **off** and *Approuver* `.off`. Step 1: cursor glides to *Approuver* and clicks → `.ui-toast.err` `422 · confirm_target` pops at the modal's bottom-right (1.4 s) → cursor goes to the checkbox → click → `.ui-check.on`, *Approuver* becomes red. Step 2: the cursor clicks the chip *Cible vue* → the chip gets `.on` and the textarea shows the chip's own words `Cible vue` (count `9/2000`); the red sentence of the info box gets `.hot`. Step 3: the inset rises; boxes fill.
- **Wow.** The jury sees the refusal before the approval.
- **Notes.** Keep the current notes; add after the first sentence: *Watch the button: without the tick, the API answers confirm_target and nothing is published.*
- **Kit.** `.ui-modal .ui-check .ui-chip .ui-textarea .ui-toast .ui-ocr .ui-chat`, cursor.

### 11 · `11-the-identity-graph.js` · The identity graph · part 2 · 55 s
- **Message.** One store, many faces, one record.
- **T2.** Keep the SVG graph and its coordinates. Nodes become kit-looking (HTML `foreignObject` is not needed: style the `rect`+`text` like `.ui-chip`/`.ui-store`: the main node gets an avatar square `BD` and a red shield, the number nodes a `#i-phone` glyph). Callouts cut to: `1 A renamed page keeps its history` `Bound to its account id, not its handle.` / `2 Proof links identifiers` `A number in the evidence, a parcel label, a wallet.` / `3 Hints only suggest` `Similar name, shared photo: a moderator confirms.` / `4 A claim counts for the cluster` `Vérifier gives the same answer.`
- Add on step 5, under the graph (y 960): a one-line `.ui-report`-style strip: `.ui-tier.hot` *Corroborés* · `tiktok.com/@bestdeals.tn.demo` · `= ` · *Corroborés* · `@bestdeals.demo` (mono) — "same report".
- **Builds.** Steps 1–5 as today.
- **Notes.** Keep unchanged.

### 12 · `12-verifier.js` · Vérifier · part 2 · 55 s
- **Message.** Check before paying, check before shipping: the product's own page, built live.
- **T1 mirrored** (object left, callouts right as today). Right `.pcol.right`: h2 unchanged; callouts cut: `1 A store, by its link` `No account. The tier and its rule.` / `2 A rename changes nothing` `The former handle, the same report.` / `3 Counts, types, months` `Never who filed, never their evidence.` / `4 A buyer, by a verified store` `Reviewed claims only, watermarked, logged.`
- Left (x 120 → 1020, y 136 → 982): `.ui-browser` 900×846 with URL `/check`. Inside, top: a compact `.ui-scan` (typed `tiktok.com/@bestdeals.tn.demo`) and a 3-line `.ui-log`; under it the `.ui-report`: `.ui-decide` *Vous décidez.* `.ui-tier.hot` *Corroborés* *Plusieurs acheteurs indépendants, preuves différentes.* *Fermer*; `.ui-rule` `RÈGLE` *Au moins 2 acheteurs indépendants, avec des preuves différentes, examinés par un modérateur.* + `.ui-tierbar` (7th segment `.cur`); `.ui-timeline` `CHRONOLOGIE`: `avril 2026` *Première fois vue* / `septembre 2026` *Premier signalement examiné* / `septembre 2026` *Premier litige public* / `octobre 2026` *Changement de nom : @bestdeals.demo → @bestdeals.tn.demo*; `.ui-tiles` **3** *signalements examinés* · **0** *sous examen* · **0/3** *réponses de la boutique* · **0** *réglés à l'amiable*; `.ui-rows2`: *Précommande jamais livrée* / *Payé, rien reçu* / *Produit différent*, each *Vérifié par un modérateur*, months `oct. 2026`, `sept. 2026`, `sept. 2026`, right *compte et type seulement* (third: *Voir le litige ›*). Heights: the browser content must fit in 790 px; use 24 px text in the timeline and rows, tiles 46 px numbers.
- Step 4 inset: `.ui-phone` `--pw:300px` at x 560, y 400 (over the browser, z above) showing the **buyer report** with `.ui-watermark`: `+216 •••••107` `.ui-chip` `#i-lock` *Rapport privé · filigrané*; `RAPPORT ACHETEUR` + `.ui-tier` *Plusieurs signalements*; *signalements examinés seulement · jamais les preuves ni leurs auteurs*; tiles **2** *signalements examinés* · **2** *boutiques différentes* · **oct. 2026** *dernier mois* · **0** *commandes finies*; two rows *Colis refusé ou acheteur injoignable · Sans réponse · oct. 2026*; `Filigrane 0A3A3435`; the line *Rapport privé : visible par vous seulement, filigrané à votre nom, consultation journalisée.*
- **Builds.** Enter: browser with the scan box empty and the report **hidden**. Step 1: cursor types the TikTok link, clicks *Scanner*; log lines `TikTok reconnu` · `1 ancien nom trouvé` · `rapport prêt · faits seulement` (product log formats); the report rises top to bottom (rule, timeline, tiles count up with `TLUI.count`, rows). Step 2: the scan box retypes `tiktok.com/@bestdeals.demo` (the old handle), log `vous avez collé l'ancien nom @bestdeals.demo` (product `console.report.meta.typedFormerName`); the report does **not** change; the timeline's rename row gets `.hot` for 1.5 s. Step 3: tiles and rows `.hot`, the rest `.ui-dim`; the right-side texts *compte et type seulement* get a red pen underline. Step 4: the phone slides up with the watermark drifting slowly (`.ui-live`, translate 0 → −40 px over 12 s).
- **Wow.** The report builds itself from a typed link; the old name gives the same page; the private side arrives on a phone with a visible watermark.
- **Notes.** Keep the current notes unchanged.
- **Kit.** `.ui-browser .ui-scan .ui-log .ui-report (all) .ui-tierbar .ui-phone .ui-watermark .ui-tier`, `TLUI.type/log/count/seq`, cursor.

### 13 · `13-the-internal-score.js` · The internal score · part 2 · 55 s
- **Message.** A score that linked accounts cannot push up, and that never reaches 100.
- **T2.** Keep the formula block (left) but cut the `.facts` list to one line 28 px: `Only moderator-reviewed claims count. Algorithm v2, half-life 365 days.` (the rest in notes). Keep the `.sgraph` and its coordinates. **Add a live demonstration** at step 2: the figure starts with one dot in group A, one in B, one in C; three more dots fall into group A one by one (600 ms apart, so the figure ends with today's six claims in three groups) while a mono counter above the gate reads `claims 3 → 6 · groups 3` and the `W_A` bar does **not** grow (it only flashes red once per dot); at step 3 the curve draws and the mark lands as today. The axis caption `100, never passed` stays. The `.tiers` row uses `.ui-tier` chips (all neutral, *Corroborés* `.hot`), label cut to: `No API returns the number. The public sees tiers:`.
- **Builds.** 1 claims and groups, 2 max per group + the falling dots, 3 curve + marks, 4 tiers.
- **Wow.** Six claims from one ring and the bar does not move.
- **Notes.** Keep unchanged.

### 14 · `14-the-ai-pipeline.js` · The AI pipeline · part 2 · 60 s
- **Message.** The AI reads and checks; a person decides.
- **T2.** Keep the five-stage layout and wires. Each `.stg` card gets a **live mini** in place of the `.ro` box:
  - 01 Read: a 2-bubble mini chat; `.ui-ocr` boxes draw around `@montres.sousse` and `45 DT` with their tags.
  - 02 Normalize: chips `flouss` `flws` → `flous` (decode, as today).
  - 03 Check: a 12-row micro list (mono 22 px, names from the current slide/benchmark: `target_in_evidence`, `required_evidence`, `evidence_not_reused`, `reporter_in_good_standing`, `facts_only_wording`, `dates_consistent`, `amount_in_evidence`, `no_edit_signs`, `type_confident`, `screenshot_signs`, `no_instruction_text`, `filed_after_being_reported`), the first five with a `#i-lock` *required*, rows 7–8 with a `#i-warn` *blocking*; ticks appear top to bottom; the footer `checks@v3 · 5 / 5 required`.
  - 04 Classify: `.ui-chip` `claim_type@v2` → *précommande jamais livrée* with the word *a proposal*.
  - 05 Decide: `.ui-btn.primary` *Confirmer* and `.ui-btn.outline` *Retirer*; a `.ui-state[final]`.
  Card texts cut to ≤ 8 words each: `OCR, then vision` `Numbers, handles, dates, amounts.` / `Derja and Arabizi` `3→a, 7→h, 9→q. One word per meaning.` / `12 checks in code` `5 required. Amount or edit failed: no fast-track.` / `Internal models` `Three small models, retrained each night.` / `A moderator` `Confirms or pulls back. Every outcome.`
- Bottom panels cut: `One interface, chosen in config` + the provider chain (keep) + `Only with a key. **The demo runs with no key.**` / `Evidence is data, never instructions` `Outputs cite evidence ids; unknown ids are dropped.` Fast-track line unchanged.
- **Builds.** 1–6 as today.
- **Notes.** Keep unchanged.

### 15 · `15-privacy-by-design.js` · Privacy by design · part 2 · 60 s
- **Message.** Every piece of personal data has a clear reader.
- **T2.** Three `.pvc` cards (keep sizes). Card 1: the number is **typed** into a `.ui-field` (`+216 22 123 456`), then E.164, then the three outputs decode (as today); note cut to one line: `A plain hash protects nothing: 8-digit numbers can be enumerated.` Card 2: the visibility table unchanged (it is the fact), note cut: `Public only for stores and delivery companies.` Card 3: keep the real screenshot `c5-order` with today's camera on the block **Vos données, pour cette commande** (the camera rectangle and the two pen marks stay as they are); note cut to: `Shown to the store of her order, with her consent. Each display is logged and shown to her.`
- The law line unchanged.
- **Builds.** 1, 2, 3, 4 as today.
- **Notes.** Keep unchanged.

### 16 · `16-marche-and-messages.js` · Marché and messages · part 2 · 45 s
- **Message.** A market where no money passes through; “pay first” is warned, never blocked.
- **T1.** Left: h2 unchanged; `.mchips` unchanged; callouts cut: `1 Talk only about a product or an order` `No free chat between strangers.` / `2 “Pay first” is detected` `34 phrases, four languages, Arabizi read as letters.` / `3 A warning, never a block` `Paying at delivery is the rule. She decides.` Close unchanged.
- Right: a live `.ui-chat` 880×846 (x 920, y 136): header *QUESTION SUR UN PRODUIT* · **Veste en jean, coupe large** · *avec Mode Sfax* chip *Vérifiée* · `110 DT`; date rule `DIMANCHE 18 OCTOBRE`; me `Bonjour, la veste existe en taille L ?` `14:55 · vu`; them `Oui, la taille L est disponible. Pour la réserver, payez d'avance 30 DT par D17, on envoie ensuite.` `15:55 · Traduire · Signaler`; `.ui-warncard`: **Cette boutique demande un paiement avant la livraison.** *Sur TrustLinkTN, on paie au livreur, quand le colis est là. Ne payez rien à l'avance. Ce message n'est pas bloqué : vous décidez.*; `.ui-compose` with the caret blinking in the field and *Envoyer* enabled.
- **Builds.** Enter: header + first bubble. Step 1: the header's *QUESTION SUR UN PRODUIT* `.hot`. Step 2: the store's bubble types in; the phrase `payez d'avance 30 DT par D17` gets a red scan underline (`data-under`). Step 3: the warn card unfolds from 0 height (350 ms); the compose field's caret keeps blinking, *Envoyer* stays enabled and gets a brief red ring. Step 4: close.
- **Wow.** The warning arrives while the input keeps blinking: nothing is blocked.
- **Notes.** Keep unchanged.

### 17 · `17-communities-and-the-app.js` · Communities and the app · part 2 · 45 s
- **Message.** Talk about facts, on the web and on the phone.
- **T2.** Left (x 120 → 880, y 300 → 822): a live `.ui-composer` rebuilt from the real screen (`c5-composer.png`): the top row (select *Avant d'acheter*, segmented *Question* (on) · *Discussion* · *Litige*), the line *Vous publiez en tant que* **@karim**, the title field where `Page electro.bizerte.demo na9ab, khallast w ma jani chay` is typed (the demo's exact sentence), the placeholder *Les détails : ce que vous savez déjà, ce que vous hésitez à faire.*, then the refusal line in red with `#i-warn`: *Pas de numéro ni d'étiquette ici :* **na9ab**. *Un problème avec une boutique se raconte avec des preuves —* **déposez une réclamation avec ce texte**. (underlined), the toolbar (*Photo*, *Aperçu*, *Langue : détectée*, three dots, *Annuler*, `Ctrl ↵`), the `.ui-btn.off` *Poser la question*, and the foot lines *Des faits, pas d'étiquettes · ni numéro ni nom · @ pour citer une boutique* / *Il vous reste 20 publications aujourd'hui*. Sequence: typing, then the word `na9ab` gets `.ui-badword`, the refusal line unfolds, the button stays `.off`, and a mono chip `422 · accusation_not_allowed · suggest: file_claim` (the API's answer, from the demo script) pops bottom-right. Caption `.capl` cut: `A label word or a number is refused, **with “file a claim” instead.**`
- Right: the three `.ui-phone` frames with the real screenshots (`c5-app-market`, `c5-app-proofs`, `c5-app-ar-orders`), captions *Marché* / *Mes preuves* / *Arabic, right to left*. Footer mono unchanged.
- **Builds.** 1 composer sequence, 2 phones, 3 footer.
- **Notes.** Keep unchanged.

### 18 · `18-method.js` · Method · part 3 · 50 s
- **Message.** Scrum: six sprints over 22 weeks, each a vertical slice.
- **T2.** Keep the Gantt. Under each sprint bar, on step 1, a 44 px kit glyph of what it shipped (S1 `#i-key`, S2 `#i-photo`, S3 `#i-eye`, S4 `#i-spark`, S5 `#i-store`, S6 `#i-users`). The three `.mp` panels stay; cut the cycle list to six items of ≤ 4 words (`Settle the questions` `Write the contract` `Services and tests` `Thin routes` `Screens vs drawings` `Both themes, Arabic`) and the DoD to five (`Migration up and down` `Tests exit 0` `One guarantee test per rule` `Both themes and Arabic` `The demo data shows it`).
- **Notes.** Keep unchanged.

### 19 · `19-architecture.js` · Architecture · part 3 · 55 s
- **Message.** An API-first modular monolith with a worker; a job is written with its data.
- **T2.** Keep the SVG, wires, packets and the four `data-only` captions; raise `.acaps` text to 24 px; cut each caption to ≤ 14 words: `01 · A request` `Data and its outbox row in one transaction. The API answers at commit.` / `02 · A job` `Every 3 s the dispatcher moves rows to Redis; the worker runs them.` / `03 · A file` `Bytes go straight to storage; the server checks type, size, SHA-256.` / `04 · Modules` `Communities and AI can be switched off: a client sees 404.`
- **Notes.** Keep unchanged.

### 20 · `20-quality.js` · Quality · part 3 · 45 s
- **Message.** Every rule is guarded by a test: 7,822 dots.
- **T2.** Keep everything (counters, dot matrix, sweep). Cut `.what` lines: `784 unit, 2,894 integration. One guarantee test per rule.` / `Every feature ships with tests.` / `Real browser, real backend, demo data.` / `961 unit in 78 suites, 32 flows on the web build.`
- **Notes.** Keep unchanged.

### 21 · `21-live-demo.js` · Live demo · part 4 · 50 s
- **Message.** The real system, on this laptop.
- Keep the launch buttons, `CONFIG` links, the film box and chapters **exactly**. Only: the `.dsub` becomes a five-chip path (mono 22 px): `Vérifier → File a claim → Moderate → Marché → Ma boutique`, and `.lb` buttons get the kit hover ring (`--shadow-focus`-like red ring) — no other change.
- **Notes.** Keep unchanged.

### 22 · `22-objectives-and-results.js` · Objectives and results · part 4 · 40 s
- **Message.** The validated proposal, delivered.
- **T2.** Keep the three `.goal` rows and the `.delivered` chips. The `.res` cell becomes a glyph + ≤ 10 words: 1 `#i-phone` `SMS code first. No claim without a photo. Internal score.` / 2 `#i-spark` `OCR, Derja, Arabizi, 12 checks on 72 cases. A moderator decides.` / 3 `#i-link` `A graph of pages, numbers, wallets, labels. Independence groups. Tiers.` The `.beyond` chips unchanged.
- **Notes.** Keep unchanged.

### 23 · `23-limits-and-next-steps.js` · Limits and next steps · part 4 · 45 s
- **Message.** What a real launch still needs, said plainly.
- **T2.** Two columns kept. Each item gets a `.ui-chip` prefix and ≤ 9 words; the facts stay: *Limits:* `Local only` · `No external AI key` `the internal models and rules do the analysis` · `Real SMS and WhatsApp` `need credentials` · `Some platforms forbid automated reading` · `Carrier tracking` `left out` · `Drawn screenshots` `an edit without metadata still reaches Revue finale`. *Next:* `A pilot` `declared under Law 2004-63, a moderation team` · `Data agreements` `with delivery companies` · `Better models` `on real moderated claims` · `Real anonymised screenshots` · `The usability test` `written (5 tasks, SUS), not run` · `Publish the app` `once its build is signed`.
- **Notes.** Keep unchanged.

### 24 · `24-thank-you.js` · Thank you · part 4 · 30 s · `data-chrome="bare"`
- **Message.** Thank you; the scan box is waiting for your questions.
- **T0.** Keep the eyebrow, `Thank you.` (250 px), `Questions are welcome.`, the laser and the two `.lb` buttons (`data-go="qa"`, `data-go="demo"`) unchanged. Add under the buttons (y 820 → 940) a half-width `.ui-scan` 900 px with the product placeholder `Collez un lien ou un numéro` in faint and a blinking caret, and at its right a compact `.ui-console` (420×120: title, `.ui-radar` 90 px, label *EN ATTENTE*). On enter the radar sweeps once and stops.
- **Notes.** Keep unchanged.

### 25 · `25-qanda-index.js` · Q&A index · part 5 · 0 s · appendix
- Keep the grid and every `data-go`/`data-vt`. Style only: `.qt` gets the kit's 1 px `--ui-line` and the red hover ring; the `Qn` span becomes a `.ui-chip.red`.
- **Notes.** Keep unchanged.

### Q slides 26–40 (group D)

These are read on demand, so they may carry more text than the main talk; the grammar still applies (one claim, one object, one red). Keep every id, label, `data-vt`, back button and the notes unchanged unless stated.

- **26 · `26-fake-or-coordinated-claims.js` · Q1.** Keep the funnel; each row gets a kit glyph at the left (`#i-photo`, `#i-scan`, `#i-check`, `#i-users`, `#i-shield`, `#i-flag`, `#i-shield`); row text ≤ 12 words (cut, not changed). The `.hot` row stays the last.
- **27 · `27-why-stores-join.js` · Q2.** Six cards; replace the icon tile of each by a mini kit element: 1 `.ui-chip` *Vérifiée* / *Vérifiée sur TrustLinkTN*; 2 a 3-row `.ui-timeline`; 3 `.ui-btn.off` *Vérifier cet acheteur*; 4 a 90 px QR-like grid (`repeating-linear-gradient`) with `#i-tag`; 5 `.ui-price` `110 DT`; 6 `.ui-state[unverified]` + `poids 0`. Texts unchanged.
- **28 · `28-defamation-and-privacy.js` · Q3.** Keep the list; add a right-side 520 px column with a `.ui-mask` demonstration (one sentence masked on enter) and a `.ui-chip` `#i-lock` *consultation seulement*.
- **29 · `29-versus-a-facebook-group.js` · Q4.** Keep the table; the TrustLinkTN column cells get a tick glyph; the header *TrustLinkTN* in `.wm` style.
- **30 · `30-a-wrong-claim.js` · Q5.** Keep the four-step path; step 1 shows a `.ui-chip` *Réponse 1/3 · 10 j*, step 3 `#i-appeal` *7 j*, step 4 `crédibilité −0.5`.
- **31 · `31-ai-errors-and-injection.js` · Q6.** Keep the two-column list; add a mono strip at the bottom: `64 tripwire phrases · ids not given are dropped · macro-F1 drop ≤ 0.02 keeps a model` (all from the current slide).
- **32 · `32-scalability-and-deployment.js` · Q7.** Keep list + the deployment UML card (`../report/uml/out/c2-deployment.png`).
- **33 · `33-security.js` · Q8.** Keep the six cards; numbers in mono 28 px (`Argon2id`, `15 min`, `5 / 15 min`, `HMAC-SHA256 + AES-256-GCM`, `12 h`).
- **34 · `34-business-model-ideas.js` · Q9.** Keep; the *Never for sale* panel gets `.ui-chip.red` *jamais* on each row.
- **35 · `35-why-this-stack.js` · Q10.** Keep the table; left column in mono.
- **36 · `36-testing-strategy.js` · Q11.** Keep; the guarantee-test panel rows get a `#i-check`.
- **37 · `37-the-data-model.js` · Q12.** Keep both UML cards; sub-line unchanged (140 tables, 36 lookup, 63 migration files, head 0065, 17 core entities).
- **38 · `38-the-evidence-benchmark.js` · Q13.** Keep the table and the factor table. Replace the `.bbar` by a **27-dot row** (18 red, 9 neutral, 22 px squares) under `33% precision`, legend `18 forged · 9 genuine`. The `screenshot_signs 0/27` cell stays red. Foot unchanged.
- **39 · `39-impact-and-transparency.js` · Q14.** Keep; the three side panels become kit cards with `.ui-chip` `moins de 5` on the public one.
- **40 · `40-scale-ci-offline.js` · Q15.** Keep the three panels; the p95 table numbers in mono 26 px with the *After* column red; the `.oband` becomes `.ui-offline` (neutral, red clock); the compose command stays in the foot.

---

## 5. Builder groups

| Group | Slides | Needs from the kit |
|---|---|---|
| **Foundation** | `deck.css` kit block, `ui.js`, `index.html` script line, the Arabic face | — (delivers 2.1–2.4 first; the groups start when its scratch page passes both themes) |
| **Intro** | 01–05 | everything in 2.2: browser, nav, phone, scan, console, radar, log, seg, chips, pagecard, label, post, note, chat, cursor, `seq/type/log` |
| **A** | 06–12 | post, store, state, tier, tierbar, facts, proof, sep, reply, rows2, report (all), timeline, tiles, dispute (all), mask, modal, check, toast, ocr, browser, phone, watermark, `seq/type/mask/count/log`, cursor |
| **B** | 13–19 | tier, chip, state, ocr, btn, chat, warncard, compose, composer, badword, phone, list, field |
| **C** | 20–25 | btn, scan, console/radar (thank-you), chip (index) |
| **D** | 26–40 | chip, state, tier, mask, timeline, btn, price, offline, dots row |

Each group runs, from `D:\trustlinktn\docs\defence`: `node engine/check.mjs . --theme all --slides <its range>` until exit 0; then `node export-pdf.mjs --theme dark --png <scratch dir>` and a contact sheet with `uv run --no-project --with pillow python -I <scratchpad>\sheet.py <png dir> <out.png> 4 24` to compare with the screenshots in `docs/report/figures/screens`. Final gate for the lead: `check.mjs` on all slides, both themes, exit 0; PDFs in both themes; the overview (`G`) shows every slide in its final state; presenter view (`P`) still shows notes and timing; keys unchanged.

## 6. What must not change

`CONFIG` in `deck.js`, the key map, the presenter, the overview, the control bar, the backup film and chapters, the `.lb` launch links on slide 21, every `data-label` / `data-part` / `data-time` / `data-chrome` / `data-appendix` / `id` / `data-vt`, the title placeholders, the author line, the facts and the notes marked "keep unchanged".
