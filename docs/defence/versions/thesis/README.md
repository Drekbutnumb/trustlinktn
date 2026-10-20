# Thesis defence (English)

An academic defence deck for TrustLinkTN, in English only. It follows the report: nine sections numbered like the report, assertion-evidence titles (every title is a sentence that states the claim), figures and tables with captions "Fig. n" / "Table n" and a "Report, §" citation, and bibliography numbers in the footers. Look: paper (light) and ink (dark), serif claims over IBM Plex Sans evidence, the flag red as the only accent. 44 slides: a main talk of 29 timed slides, a live-demo hand-over, a closing slide and a 15-slide appendix of 14 prepared answers.

## Open it

Double-click `index.html` (works from `file://`), or serve the repository root over http and open `/docs/defence/versions/thesis/`. Everything is offline; the fonts come from `frontend/public/fonts`.

## Keys

H help · P presenter window (notes, next slide, clock) · G or Esc overview · F full screen · T theme (Paper / Ink) · S step mode · B black screen · digits + Enter go to a slide.

## Timing

| Section | Slides | Outline | Seconds |
|---|---|---|---|
| Opening | 1–2 | | 65 |
| 1 Context | 3–4 | 1½ min | 90 |
| 2 Question | 5–6 | 1½ min | 85 |
| 3 State of the art | 7 | ¾ min | 45 |
| 4 Method | 8 | ¾ min | 45 |
| 5 Design | 9–12 | 2¾ min | 170 |
| 6 Contributions | 13–21 | 7 min | 420 |
| 7 Evaluation | 22–24 | 2½ min | 145 |
| 8 Limits | 25–26 | 1¼ min | 80 |
| 9 Conclusion | 27 | ¾ min | 40 |
| Live demonstration, closing | 28–29 | | 80 |

29 timed slides, 1265 s, **21:05** in all (the outline minutes are rounded to the quarter minute). Then the demo hand-over (slide 28, localhost links), the closing (slide 29) and the 14 prepared answers, reached from the index on slide 30; every answer has a button back to it.

## The section strip

Every running head of sections 1 to 9 carries nine small ticks: the sections already shown are grey, the current one is red, so the audience always sees where the talk is. It is built by `version.js` from each slide's `part`; Opening, Demo and Appendix slides have none.

## Slides

| # | File | Title | Part | s |
|---|---|---|---|---|
| 1 | `01-title.js` | Title | Opening | 40 |
| 2 | `02-outline.js` | Outline | Opening | 25 |
| 3 | `03-context.js` | Context: four shop windows, one chat, cash at the door | 1 · Context | 50 |
| 4 | `04-weak-identities.js` | Weak identifiers, unchecked proof, exposed people | 1 · Context | 40 |
| 5 | `05-research-question.js` | Research question and three technical questions | 2 · Question | 50 |
| 6 | `06-objectives.js` | Objectives and expected outcomes of the proposal | 2 · Question | 35 |
| 7 | `07-state-of-the-art.js` | State of the art: four existing practices | 3 · State of the art | 45 |
| 8 | `08-method.js` | Method: Scrum, six sprints over 22 weeks | 4 · Method | 45 |
| 9 | `09-requirements.js` | Requirements: actors, use cases, qualities | 5 · Design | 40 |
| 10 | `10-principles.js` | Eight principles enforced in the code | 5 · Design | 45 |
| 11 | `11-architecture.js` | Architecture: an API-first modular monolith with a worker | 5 · Design | 50 |
| 12 | `12-data-model.js` | Global class diagram: 17 core entities | 5 · Design | 35 |
| 13 | `13-sprint1.js` | Sprint 1: accounts, identity, store verification | 6 · Contributions | 50 |
| 14 | `14-sprint2.js` | Sprint 2: claims, evidence, moderation | 6 · Contributions | 55 |
| 15 | `15-sprint3-public.js` | Sprint 3: public disputes and their three states | 6 · Contributions | 45 |
| 16 | `16-sprint3-verifier.js` | Sprint 3: Vérifier, before paying and before shipping | 6 · Contributions | 45 |
| 17 | `17-sprint3-score.js` | Sprint 3: the trust score and the public tiers | 6 · Contributions | 50 |
| 18 | `18-sprint4-ai.js` | Sprint 4: the AI reads and checks, a person decides | 6 · Contributions | 50 |
| 19 | `19-sprint4-checks.js` | Sprint 4: twelve deterministic checks and the fast-track | 6 · Contributions | 45 |
| 20 | `20-sprint5.js` | Sprint 5: the Marché, orders and messages | 6 · Contributions | 40 |
| 21 | `21-sprint6.js` | Sprint 6: communities, the phone application, onboarding | 6 · Contributions | 40 |
| 22 | `22-tests.js` | Evaluation: 7,822 automated tests | 7 · Evaluation | 40 |
| 23 | `23-benchmark.js` | Evaluation: the evidence benchmark and its limits | 7 · Evaluation | 65 |
| 24 | `24-scale.js` | Evaluation: scale test and abuse lab | 7 · Evaluation | 40 |
| 25 | `25-limits.js` | Limits | 8 · Limits | 45 |
| 26 | `26-future-work.js` | Future work | 8 · Limits | 35 |
| 27 | `27-conclusion.js` | Conclusion | 9 · Conclusion | 40 |
| 28 | `28-live-demo.js` | Live demonstration | Demo | 60 |
| 29 | `29-closing.js` | Thank you | Demo | 20 |
| 30 | `30-qa-index.js` | Appendix: prepared answers | Appendix | 0 |
| 31 | `31-q1-fake-claims.js` | Q1 · Fake or coordinated claims | Appendix | 0 |
| 32 | `32-q2-why-stores-join.js` | Q2 · Why stores join | Appendix | 0 |
| 33 | `33-q3-law.js` | Q3 · Defamation and privacy | Appendix | 0 |
| 34 | `34-q4-facebook-group.js` | Q4 · Versus a Facebook group | Appendix | 0 |
| 35 | `35-q5-wrong-claim.js` | Q5 · A wrong claim | Appendix | 0 |
| 36 | `36-q6-ai-errors.js` | Q6 · AI errors and prompt injection | Appendix | 0 |
| 37 | `37-q7-scalability.js` | Q7 · Scalability and deployment | Appendix | 0 |
| 38 | `38-q8-security.js` | Q8 · Security | Appendix | 0 |
| 39 | `39-q9-business-model.js` | Q9 · Business model ideas | Appendix | 0 |
| 40 | `40-q10-stack.js` | Q10 · Why this stack | Appendix | 0 |
| 41 | `41-q11-testing.js` | Q11 · Testing strategy | Appendix | 0 |
| 42 | `42-q12-impact.js` | Q12 · Impact and transparency | Appendix | 0 |
| 43 | `43-q13-picture-sign.js` | Q13 · The sign inside the picture | Appendix | 0 |
| 44 | `44-q14-offline.js` | Q14 · A phone without network | Appendix | 0 |

## Edit

One file per slide in `slides/`; the order is the order of the `<script>` lines in `index.html`. A slide is `Deck.slide({ id, title, part, time, notes, html })`: `part` decides the section and the strip, `time` is the seconds budget shown in the presenter, `notes` is the spoken script (English). Groups with `data-build="1"`, `"2"`, … appear by themselves. Styles are in `theme.css` (tokens for Paper and Ink; `.fig`, `.tcap`, `.kv`, `.facts` with `.tight` / `.compact`, `table.table` with `.dense` and `.nw`). Figures keep their numbers in order (Fig. 1 to 21, Table 1 to 8): renumber, never leave a gap. No comments in any code, offline only.

## Sources

The audited deck `docs/defence/slides/*.js` (checked against the code on 20 October 2026), `docs/report/chapters/*.tex`, `docs/ai-benchmark.md`, `docs/improvements.md`, `docs/open-questions.md`. Images come from `docs/report/figures` and `docs/report/uml/out`.

## Rules

Facts only, never labels on a person. Invented demo stores and people only. The title slide keeps its placeholders `[Company]`, `[Name]` and `[2026/2027]` until the user fills them. English only: French appears only in product names and quoted interface text (Vérifier, Marché, Ma boutique, Non vérifié, Revue finale, Vérifié par un modérateur, "Juste" / "Faux"). Honest limits stay on the slides: drawn benchmark cases, usability test written and not run, CI not yet run on GitHub on 20 October, production images validated but never built.

## Check and export

From `docs/defence`:

```
node engine/check.mjs versions/thesis --theme all
node engine/test.mjs versions/thesis
node engine/export.mjs versions/thesis --theme paper
node engine/export.mjs versions/thesis --theme ink
```

The check renders every slide at 1920×1080, 1366×768 and 1280×720 in both themes and must exit 0. The export writes `thesis-paper.pdf` and `thesis-ink.pdf` next to `index.html`; add `--png <dir>` for one PNG per slide.
