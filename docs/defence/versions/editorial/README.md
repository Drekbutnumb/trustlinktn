# Editorial deck (English)

The defence deck of TrustLinkTN in an editorial, data-first style: a Swiss grid, one very large number or one exact SVG figure per slide, drawn from the real numbers of the project. Facts only, never labels. Two themes, Paper (light) and Ink (dark). The deck is in English only.

- 44 slides: 28 timed slides (the talk, the live-demo hand-over and the closing slide), an index of questions and 15 prepared answers.
- Main talk: 1255 s, that is 20 min 55 s (slides 1 to 28). The appendix slides carry no time.
- Presenter notes on every slide: the spoken script, in English. Square brackets in the notes and `.ph` text on slide 1 are placeholders (`[Company]`, `[Name]`, `[2026/2027]`) to fill in.
- One idea per slide, one source line per main slide ("Source: report, ..." with the unit of the figure).

## Slides

| # | File | Title | Part | Time |
|---|------|-------|------|------|
| 1 | 01-title.js | Title | Opening | 40 s |
| 2 | 02-context.js | Context | The problem | 50 s |
| 3 | 03-existing.js | Existing practices | The problem | 50 s |
| 4 | 04-problem.js | Problem statement | The problem | 45 s |
| 5 | 05-solution.js | The solution | The solution | 40 s |
| 6 | 06-rules.js | Eight rules | The solution | 50 s |
| 7 | 07-life-of-a-claim.js | The life of a claim | The solution | 60 s |
| 8 | 08-public-dispute.js | A public dispute | The solution | 45 s |
| 9 | 09-a-person-decides.js | A person decides | The solution | 45 s |
| 10 | 10-identity-graph.js | The identity graph | Inside the platform | 50 s |
| 11 | 11-verifier.js | Vérifier | Inside the platform | 50 s |
| 12 | 12-score.js | The internal score | Inside the platform | 50 s |
| 13 | 13-ai-pipeline.js | The AI pipeline | Inside the platform | 50 s |
| 14 | 14-benchmark.js | The evidence benchmark | Inside the platform | 60 s |
| 15 | 15-privacy.js | Privacy by design | Inside the platform | 50 s |
| 16 | 16-market.js | Marché and messages | Inside the platform | 40 s |
| 17 | 17-communities-app.js | Communities and the app | Inside the platform | 40 s |
| 18 | 18-sprints.js | Method | How it was built | 45 s |
| 19 | 19-backlog.js | The backlog | How it was built | 35 s |
| 20 | 20-architecture.js | Architecture | How it was built | 50 s |
| 21 | 21-scale.js | The scale test | How it was built | 45 s |
| 22 | 22-page-weight.js | Page weight | How it was built | 35 s |
| 23 | 23-failure-crawl.js | The failure crawl | How it was built | 35 s |
| 24 | 24-tests.js | Quality | How it was built | 50 s |
| 25 | 25-results.js | Objectives and results | Results | 40 s |
| 26 | 26-limits.js | Limits and next steps | Results | 45 s |
| 27 | 27-live-demo.js | Live demo | Results | 30 s |
| 28 | 28-end.js | Thank you | Results | 30 s |
| 29 | 29-qa-index.js | Q&A index | Appendix | - |
| 30 | 30-q1-fake-claims.js | Q1 · Fake or coordinated claims | Appendix | - |
| 31 | 31-q2-why-stores-join.js | Q2 · Why stores join | Appendix | - |
| 32 | 32-q3-law.js | Q3 · Defamation and privacy | Appendix | - |
| 33 | 33-q4-facebook-group.js | Q4 · Versus a Facebook group | Appendix | - |
| 34 | 34-q5-wrong-claim.js | Q5 · A wrong claim | Appendix | - |
| 35 | 35-q6-ai-errors.js | Q6 · AI errors and injection | Appendix | - |
| 36 | 36-q7-deployment.js | Q7 · Scalability and deployment | Appendix | - |
| 37 | 37-q8-security.js | Q8 · Security | Appendix | - |
| 38 | 38-q9-business.js | Q9 · Business model ideas | Appendix | - |
| 39 | 39-q10-stack.js | Q10 · Why this stack | Appendix | - |
| 40 | 40-q11-testing.js | Q11 · Testing strategy | Appendix | - |
| 41 | 41-q12-data-model.js | Q12 · The data model | Appendix | - |
| 42 | 42-q13-edit-signs.js | Q13 · The edit signs at other settings | Appendix | - |
| 43 | 43-q14-transparency.js | Q14 · Impact and transparency | Appendix | - |
| 44 | 44-q15-offline-ci.js | Q15 · CI, images and the phone without network | Appendix | - |

Slide 28 has two buttons: "Answers to likely questions" (slide 29) and "Back to the live demo" (slide 27). Slide 29 links to each answer; each answer has an "All questions" button back to slide 29.

## Structure

```
index.html      loads the engine, charts.js, one script per slide, then version.js
theme.css       the Paper and Ink themes and every slide style (tokens only, no other colour than the flag red)
charts.js       Fig: SVG helpers (text, rect, line, circle, path, scale, arrow, fmt) used by every figure
version.js      Deck.config (title, language, themes, build timing) and the count-up of the big numbers
slides/NN-*.js  one file per slide: Deck.slide({ id, class, title, part, time, notes, html })
```

To edit a slide, edit its file. To reorder, move its `<script>` line in `index.html`. A figure is an SVG built in its slide file from the numbers of the report, with `Fig`; its coordinates are those of its `viewBox`, so a text that does not fit gets a line break or a new coordinate, never a smaller font. Add `data-count="N"` to a number to make it count up (a `%`, a thousands comma or a trailing `×` in the text is kept). Groups appear by themselves with `data-build="1"`, `"2"`, and so on.

## Sources and numbers

Only these sources are used: the audited deck `docs/defence/slides` (40 slides with notes, checked against the code on 20 October 2026), the report chapters `docs/report/chapters`, `docs/ai-benchmark.md`, `docs/improvements.md` and `docs/open-questions.md`. Nothing is invented.

- Backend 3,678 tests (784 unit, 2,894 integration); website 2,703 unit and 448 end-to-end; phone app 961 unit and 32 flows; 7,822 in all.
- API: 542 operations on 473 paths. Data: 140 tables, 36 of them lookup tables, 63 migration files.
- Twelve evidence checks (checks@v3). Benchmark: 72 drawn cases, fast-track precision 33%, the in-picture sign saw 0 of 27 edits at factor 2.5.
- Failure crawl: 111 pages, 444 checks. Scale test: 50 times the demonstration data. Page weight: 622,448 bytes down to 40,057.

Wording rules: facts only, never labels about people or stores; the public states of a dispute are exactly "Non vérifié", "Revue finale" and "Vérifié par un modérateur"; stores and people in the examples are invented. No comments inside the HTML, CSS or JS files; the explanations are in this file.

## Run

- Launcher: `docs/defence/versions.html` lists "Editorial deck". Or open `versions/editorial/index.html` directly (it works from a double click and over http when the server root is the repository root).
- Keys: arrows or Space to move, G for the overview, P for the presenter window, T to change the theme (Paper, Ink), N for the notes, S for step mode, F for full screen, B for a black screen, H for help. `#N` in the address opens slide N.

## Check and export

From `docs/defence`:

```
node engine/check.mjs versions/editorial --theme all
node engine/test.mjs versions/editorial
node engine/export.mjs versions/editorial --theme paper --png <dir>
node engine/export.mjs versions/editorial --theme ink --png <dir>
```

`check` must exit 0 (no clipped content, no overlap, nothing outside the 48 px margin, no broken image, no console error, 264 renders: 44 slides, 3 screen sizes, 2 themes). `export` writes a 44-page PDF per theme (next to the deck unless `--out` is given) and one PNG per slide with `--png`.

## Honest limits

- The benchmark cases are drawn screenshots, not real ones; the figures say so.
- The usability test is written and was not run.
- The CI workflow is set up and had not run on GitHub on 20 October 2026.
- The Docker production images are defined and validated, and were never built.
- Item 5 of `docs/improvements.md` (the client IP behind the website server) is deferred.
- The live demo (slide 27) needs the website on 127.0.0.1:3000 and the API on 127.0.0.1:8000; the backup is the recorded film of the original deck.
