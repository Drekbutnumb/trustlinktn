# Handoff: strict application of the three reviews to the report (27 October 2026)

## Goal (the user's words: "extremely strictly, every single thing asked, nothing out of your head")
Apply to the report in `docs/report` ONLY what the three reviews ask, every item, true to the code. The binding list is
`docs/report/REVIEW-CHECKLIST.md` (rules + item IDs R1-R49, D-x.y, DC1-DC8, F1-F3, host facts, deferred items).
The reviews: `C:\Users\Ravens\.claude\uploads\5b5c89f1-11bf-4c99-a3ce-1d5eed77ba19\` `8054ae05-Rapport_evaluation_PFE_TrustLinkTN.pdf`
(rapporteur), `d345a2d7-Diagram_Review_TrustLinkTN.pdf` (diagrams), `cfb2e7ef-Revue_diagrammes_PFE_TrustLinkTN.pdf`
(French diagrams).

## State now (nothing committed; HEAD a8631e8 holds an earlier NON-strict attempt: never copy its content, only
verified facts or sources)
- The report sources are restored to commit `15131e0` (chapters, frontmatter, uml/src, main.tex).
- Technical changes kept (needed by the items): `preamble.tex` (rotating package for landscape diagrams, `\_` breakable,
  `\chaptertitlename` in headers for appendices), `uml/style.iuml` (ref frames black, `hide circle`; the Gantt must not
  include style.iuml any more), `tools/uml-size.py` (font >= 7.6 pt check, knows sidewaysfigure), `tools/order-bib.py`.
- DONE by agent "c1-new": `chapters/c1-context.tex`, `c1-related-work.tex`, `c1-legal.tex`, `c1-business.tex`,
  `bib-c1-extra.tex` (items R30, R34, R36, R37), log in `review-log/c1-new.md`. Not wired yet. Audit them too.
- Code facts with file:line for the diagrams and the text: `docs/report/uml/CONVENTIONS.md`.

## What to do
1. Run ONE workflow (Sonnet agents, effort medium) with five apply agents and then one appendices + wiring agent. Base
   their prompts on the stopped script
   `C:\Users\Ravens\.claude\projects\D--trustlinktn\5b5c89f1-11bf-4c99-a3ce-1d5eed77ba19\workflows\scripts\report-strict-review-redo-wf_0952f86e-7ec.js`
   (COMMON block, the scopes front-ch1, ch2, ch3, ch4, ch5 with their item lists, the appendices agent with the exact
   wiring). Do NOT rerun c1-new. Do NOT add Fable text auditors (the user's decision).
2. Diagrams: one Fable check of the changed diagrams only (display: readable, no overlaps, no needless crossings,
   fonts >= 7.6 pt; and that each diagram applies exactly its D-items, nothing more).
3. Text audit by yourself (not an agent): for every file, `git diff 15131e0 -- docs/report/<file>`, map each change to an
   item ID (using `review-log/*.md`); revert anything no item asks for; apply what is missing.
4. Build: `powershell -NoProfile -ExecutionPolicy Bypass -File D:\trustlinktn\docs\report\build.ps1` (must end
   "0 stranded heading(s)"), `uv run --no-project python -I tools\uml-size.py <all chapters + appendices>` (0 problems),
   no undefined references, `tools/order-bib.py` for the citation order.
5. Give the user a coverage table: every item ID -> where it is in the PDF (page) -> done / not done (why) / waits for the
   user's data. Update `docs/report/QUESTIONS.md`. Commit (message file with `git commit -F`, never `-F -` in
   PowerShell), push, send `main.pdf`.

## Rules the user set
- Strict: no extra content, no new figures except where the checklist allows, never split a diagram (a diagram too
  wide goes alone in a sidewaysfigure), no invented reasons or numbers; user data stays a red placeholder.
- Deferred (do not touch): D-3.3 and the staff parts of D-3.1 (the staff sign-in will change; see memory
  `staff-console-plan`).
- Token care: Sonnet builds, Fable only for the diagram check, no checker layers; short plain answers.
- Bulk text edits: Edit tool or Python, never PowerShell replace loops (see memory `powershell-gotchas`).

## Working copy
You run in your own git worktree. Every absolute path `D:\trustlinktn\...` in this file, in the checklist and in the
stopped workflow script means YOUR worktree root (set the script's `R` constant to your worktree's `docs\report`).
Never edit `D:\trustlinktn` itself. The review PDFs, the French review text
(`C:\Users\Ravens\AppData\Local\Temp\claude\D--trustlinktn\5b5c89f1-11bf-4c99-a3ce-1d5eed77ba19\scratchpad\fr-review.txt`)
and the tools in `C:\Users\Ravens\tools` are outside the repository and shared. At the end: commit on your branch, push
it, then fast-forward main with `git push origin HEAD:main` (only if it is a fast-forward) and tell the user to pull
in `D:\trustlinktn`.

## Scope
The report only. No application code, no staff console, no admin or moderator changes.

## Report rules from the project memory (in case it does not load in the worktree)
- Build: `build.ps1` = PlantUML, then Tectonic, then the stranded-heading loop; it must end "0 stranded heading(s)"
  (never a heading or caption at a page bottom with its text on the next page).
- No `%` comment lines in .tex or .puml; UML always from PlantUML, printed at 7.6 pt or more; black and white diagrams.
- Facts only, never labels ("scammer", "fraud", "guilty"); public states Non vérifié, Revue finale, Vérifié par un
  modérateur; demo data are invented stores and people.
- Red `\placeholder{}` for the user's unknown data; questions go to `docs/report/QUESTIONS.md`, never stop to ask small
  things.
- Ask the user before any download or install.
