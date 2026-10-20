# Engineering blueprint (defence deck)

## What it is

A technical deep-dive of the TrustLinkTN defence, in English. The look is a drafting sheet: a frame, sheet numbers, a REV A stamp, and two themes, **Navy** (dark) and **Drafting paper** (light). The architecture and the claim pipeline are SVG drawings whose wires draw themselves, and one red packet runs along the live path (slides 05, 06 and 18). French appears only for the app's own names (Vérifier, Revue finale, Ma boutique...).

The main talk is 19 timed slides, 1,250 s (20 min 50 s): problem, architecture, the claim pipeline, the guarantees, quality, then a live-demo hand-over (18) and a closing slide (19) that repeats the five-tier drawing of slide 01. After it, an index (20) opens 12 prepared answers (21 to 32, time 0). Every answer links back to the index, the index links to every answer, and the closing slide links to the index and to the demo.

| File | Title | Seconds |
| --- | --- | --- |
| `01-title.js` | Title sheet | 40 |
| `02-the-problem.js` | The problem in one drawing | 70 |
| `03-three-questions.js` | Three technical questions | 55 |
| `04-the-answer.js` | The answer in one sentence | 50 |
| `05-architecture.js` | System architecture | 90 |
| `06-the-outbox.js` | The transactional outbox | 60 |
| `07-filing-a-claim.js` | Filing a claim: the upload path | 75 |
| `08-twelve-checks.js` | The twelve checks | 80 |
| `09-fast-track.js` | The fast-track rule | 75 |
| `10-a-person-decides.js` | A person decides | 50 |
| `11-graph-and-score.js` | The identity graph and the score | 70 |
| `12-hard-rules.js` | Hard rules as guarantees | 90 |
| `13-data-model.js` | The data model | 75 |
| `14-security.js` | Security | 80 |
| `15-testing-pyramid.js` | The testing pyramid | 70 |
| `16-ci-and-scale.js` | CI and the 50× scale test | 80 |
| `17-limits.js` | Honest limits | 60 |
| `18-live-demo.js` | Live demonstration (seven links, one path of five scenes) | 60 |
| `19-closing.js` | Thank you | 20 |
| `20-qa-index.js` | Appendix: prepared answers | 0 |
| `21-q1-fake-claims.js` | Q1 · Fake or coordinated claims | 0 |
| `22-q2-why-stores-join.js` | Q2 · Why stores would join | 0 |
| `23-q3-law.js` | Q3 · Defamation and privacy | 0 |
| `24-q4-versus-a-group.js` | Q4 · Versus a Facebook group | 0 |
| `25-q5-wrong-claim.js` | Q5 · A wrong claim | 0 |
| `26-q6-ai-safety.js` | Q6 · AI errors and injection | 0 |
| `27-q7-why-this-stack.js` | Q7 · Why this stack | 0 |
| `28-q8-benchmark.js` | Q8 · The evidence benchmark | 0 |
| `29-q9-self-measure.js` | Q9 · What the platform measures | 0 |
| `30-q10-offline-phone.js` | Q10 · A phone without network | 0 |
| `31-q11-observability.js` | Q11 · Observability | 0 |
| `32-q12-business.js` | Q12 · Business model ideas | 0 |

## Sources

Every number comes from the audited deck of 20 October 2026 (`docs/defence/slides/*.js`, checked against the code), the report chapters (`docs/report/chapters/*.tex`), `docs/ai-benchmark.md`, `docs/improvements.md` and `docs/open-questions.md`. No number is invented. The honest limits are kept as they were on 20 October: the benchmark uses drawn cases, the usability test is written and not run, CI is set up and had not run on GitHub, the production images are validated and never built, and the client IP fix (item 5) is deferred. The title slide keeps its placeholders (`[Company]`, `[Name]`, `[2026/2027]`). The only images are screenshots and drawings of the report, by relative path from `docs/report/figures`.

## Commands and layout

Run from `docs/defence`:

```
node engine/check.mjs versions/blueprint --theme all
node engine/test.mjs versions/blueprint
node engine/export.mjs versions/blueprint --theme navy --png <dir>
node engine/export.mjs versions/blueprint --theme paper --png <dir>
```

`check.mjs` must exit 0 (nothing cut off, nothing overlapping, no broken image, no console error, in both themes at three window sizes). `export.mjs` writes `blueprint-navy.pdf` and `blueprint-paper.pdf` here; `--png` also saves one image per slide. Keys: arrows, `P` presenter with notes and timer, `G` overview, `T` theme, `F` full screen, `H` help.

```
index.html           loads the engine, theme.css, one script per slide, version.js
theme.css            the two themes, the frame and stamp, one block of rules per slide
version.js           title, themes, parts, build timing, sheet numbers
slides/NN-name.js    one Deck.slide({...}) per slide
manifest-entry.json  the row for versions/manifest.js
```

To edit a slide, change its file: `html` is the slide body on a 1920×1080 stage, `notes` is the spoken script, `time` its budget in seconds (appendix slides use 0 and the `Appendix` part). To reorder, move a `<script>` line in `index.html`; sheet numbers follow. A new answer needs an id, a link from `20-qa-index.js` and a `data-go="qa"` back link. No comments in any HTML, CSS or JS.
