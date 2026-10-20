# Story deck

The defence of TrustLinkTN told as a story in eight acts, in English. Two invented people from the demo data carry it: **Amira**, who buys, and **Chic Store**, which sells. Every store and person on the slides is invented demo data. Each act is a chapter card followed by one or two scenes with real screenshots of the website and the phone app. An epilogue then steps behind the story: method, architecture, proof, benchmark, limits, the live demo, the thank-you slide, and an appendix of thirteen prepared answers.

The deck is English and has no French version. French appears only where the app itself is quoted: page names and public states, as the rules require (Vérifier, Mes litiges, Non vérifié, Revue finale, Vérifié par un modérateur), the app's own words in figcaptions, chips and the offline band, and the invented Instagram chat of slide 3, written as a Tunisian page would write it.

Author: Ghazi Slema, Esprit School of Business. The title slide keeps three placeholders on purpose: `[Company]`, `[Name]` (twice) and `[2026/2027]`.

## Open it

- From the launcher: `docs/defence/versions.html`, then the card "Story deck".
- Or double-click `docs/defence/versions/story/index.html` (works from `file://`, fully offline, fonts come from `frontend/public/fonts` or the system).

## Keys

| Key | What it does |
|---|---|
| `Q` | Jump to the questions index (slide 33) |
| `D` | Jump to the live demo hand-over (slide 31) |
| `A` | Jump back to Act I (slide 2) |
| Space, arrows, click | Next / previous |
| `F` | Full screen |
| `G` or `Esc` | Overview of all slides |
| `P` | Presenter window with notes and the time budget |
| `N` | Notes |
| `B` or `.` | Black screen |
| `T` | Switch theme |
| `S` | Step mode: next reveals the next group before changing slide |
| `H` or `?` | Help |

The jump keys `Q`, `D` and `A` are defined in `version.js`; the others belong to the engine (`../../engine/README.md`).

## Themes

- **Cinema**, dark, the default.
- **Daylight**, light, warm paper.

The only accent is the flag red `#E70013`. Text stays at 4.5:1 contrast or more in both themes (large text 3:1). Motion is calm, builds play by themselves, and reduced motion is respected.

## Timing

- Main talk: **20 minutes (1200 s)** over slides 1 to 32. Slide 31 budgets only the hand-over to the live system.
- Appendix: slides 33 to 46, an index and thirteen answers (Q1 to Q13), all with time 0. They are reached with `Q` or from the thank-you slide, never in the main sequence. Every answer has a button back to the index, and the index has one back to the thank-you slide.
- Presenter notes are on every slide: the spoken script, in English.

## Slides

| # | File | Title | Seconds |
|---|---|---|---|
| 01 | `01-title.js` | Title | 30 |
| 02 | `02-act-1.js` | Act I · The deposit | 10 |
| 03 | `03-the-deposit.js` | A dress, a chat, a deposit | 50 |
| 04 | `04-the-store.js` | The store's side | 50 |
| 05 | `05-the-problem.js` | The problem in one question | 55 |
| 06 | `06-eight-rules.js` | Eight rules the story obeys | 50 |
| 07 | `07-act-2.js` | Act II · The check | 10 |
| 08 | `08-verifier.js` | Vérifier: paste a link | 55 |
| 09 | `09-buyer-check.js` | The check before shipping | 40 |
| 10 | `10-one-store.js` | One store, many faces | 50 |
| 11 | `11-act-3.js` | Act III · The claim | 10 |
| 12 | `12-the-claim.js` | The claim window | 55 |
| 13 | `13-life-of-a-claim.js` | The life of a claim | 55 |
| 14 | `14-act-4.js` | Act IV · In public | 10 |
| 15 | `15-public-dispute.js` | A public dispute | 55 |
| 16 | `16-act-5.js` | Act V · A person decides | 10 |
| 17 | `17-the-moderator.js` | The moderator | 55 |
| 18 | `18-the-ai.js` | The AI reads and checks | 55 |
| 19 | `19-act-6.js` | Act VI · The store answers | 10 |
| 20 | `20-the-reply.js` | The right of reply | 45 |
| 21 | `21-act-7.js` | Act VII · Paid at delivery | 10 |
| 22 | `22-marche.js` | The Marché | 50 |
| 23 | `23-act-8.js` | Act VIII · At the door | 10 |
| 24 | `24-at-the-door.js` | The phone at the door | 50 |
| 25 | `25-epilogue.js` | Epilogue · Behind the story | 10 |
| 26 | `26-method.js` | Method: Scrum | 45 |
| 27 | `27-architecture.js` | The architecture in one picture | 55 |
| 28 | `28-tests.js` | The proof: tests | 45 |
| 29 | `29-benchmark.js` | The proof: the evidence benchmark | 55 |
| 30 | `30-vision.js` | Limits and the road ahead | 50 |
| 31 | `31-live-demo.js` | Live demo | 40 |
| 32 | `32-thank-you.js` | Thank you | 20 |
| 33 | `33-qa-index.js` | Questions · index | 0 |
| 34 | `34-q-fake-claims.js` | Q1 · Fake or coordinated claims | 0 |
| 35 | `35-q-why-stores-join.js` | Q2 · Why stores join | 0 |
| 36 | `36-q-law.js` | Q3 · Defamation and privacy | 0 |
| 37 | `37-q-facebook-group.js` | Q4 · Versus a Facebook group | 0 |
| 38 | `38-q-wrong-claim.js` | Q5 · A wrong claim | 0 |
| 39 | `39-q-ai-safety.js` | Q6 · AI errors and injection | 0 |
| 40 | `40-q-scale.js` | Q7 · Scalability and deployment | 0 |
| 41 | `41-q-security.js` | Q8 · Security | 0 |
| 42 | `42-q-stack.js` | Q9 · Why this stack | 0 |
| 43 | `43-q-testing.js` | Q10 · Testing strategy | 0 |
| 44 | `44-q-data-model.js` | Q11 · The data model | 0 |
| 45 | `45-q-transparency.js` | Q12 · What the platform measures | 0 |
| 46 | `46-q-business.js` | Q13 · Business model ideas | 0 |

Total of the main talk: 1200 s (32 slides). Appendix: 14 slides.

## Where the numbers come from

Nothing on a slide is invented. The sources are:

- the audited defence deck `docs/defence/slides/*.js`, checked against the code on 20 October 2026;
- the report chapters `docs/report/chapters/*.tex`;
- `docs/ai-benchmark.md`, for the evidence benchmark;
- `docs/improvements.md`, for what was fixed and what waits;
- `docs/open-questions.md`, for the open decisions.

Screenshots and diagrams are the report's own figures (`docs/report/figures/screens`, `docs/report/figures/composed`, `docs/report/uml/out`), referenced by relative path. The demo uses invented stores and people only; the live-demo slide points at the local system and at the backup film, 16 chapters, which plays from slide 21 of the original deck (`docs/defence/index.html#21`).

## The honest limits (slides 29 and 30)

These are stated on the slides and must stay stated:

- the evidence benchmark uses 72 drawn cases, not real screenshots; field accuracy is not measured yet;
- the usability test is written (five tasks, SUS questionnaire) but was not run;
- the CI workflow is set up but had not run on GitHub on 20 October 2026;
- the Docker production images are defined and validated, never built;
- item 5 of `docs/improvements.md` (the client IP) is deferred; it is not on a slide.

## Edit a slide

One file per slide in `slides/`, numbered in order. A file is one `Deck.slide({ id, class, title, part, time, notes, html })` call. The page order is the order of the `<script>` lines in `index.html`, so moving a slide is moving one line. The styles of every slide family live in `theme.css` (`.s-act`, `.s-scene`, `.s-ai`, `.s-q` and so on); the two themes and their tokens are at the top of that file. Deck settings, themes and the jump keys are in `version.js`. `manifest-entry.json` is the card the launcher shows.

Rules for any edit: no comments in any HTML, CSS or JS; offline only, no CDN; the flag red is the only accent; facts only, never a label on a person or a store; keep the body text at 26 px or more on scene slides and about 40 words at most per slide (data slides excepted); update the `time` of a slide and keep the main-talk sum at 1200 s.

## Check and export

From `docs/defence`:

```
node engine/check.mjs versions/story --theme all
node engine/test.mjs versions/story
node engine/export.mjs versions/story --theme dark --png <dir>
node engine/export.mjs versions/story --theme light --png <dir>
```

`check.mjs` must exit 0: it renders every slide at 1920x1080, 1366x768 and 1280x720 in both themes and reports anything cut off, overflowing, overlapping, outside the 48 px margin, a broken image or a console error. `export.mjs` writes `story-dark.pdf` and `story-light.pdf` next to `index.html` (add `--out <file.pdf>` to write elsewhere). Those PDFs are generated files: `versions/.gitignore` ignores `*/*.pdf`, so they are never committed.
