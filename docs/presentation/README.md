# TrustLinkTN — defence presentation (HTML)

Open `index.html` in Chrome or Firefox (double-click; no server, no internet needed). 37 slides for a 20-minute defence, in the order of the report. Light mode by default (`L` switches to dark). Moving the mouse shows a small bar of buttons (back, next, all slides, light / dark, notes, full screen). Very few words on screen: animated pictures explain, and `N` shows what to say on each slide (written in plain words).

| Key | What it does |
|---|---|
| `Space`, `→`, `Enter`, click | next step, then next slide |
| `←`, `Shift+Space`, click on the left edge | back |
| `O` | overview of all slides (click one to jump) |
| a number then `Enter` | jump to that slide |
| `N` | speaker notes on / off |
| `F` | full screen |
| `L` | light / dark |
| `B` | black screen |
| `P` | red pointer that follows the mouse |
| `T` | reset the timer (bottom right) |
| `Q` | the answers to likely questions |
| `A`, `G`, `R` | the score slide (Ten friends = one voice): add a claim in the same group, add an independent group, reset |
| `?` | this list |

- The deck follows the final report: the Scrum roles, the 22 weeks from 1 June to 31 October 2026, the 71 stories (32 Must, 30 Should, 9 Could), 542 operations, 65 migrations, the test counts of 20 October 2026 and the load test set-up are the report's.
- Slide 2 is the plan (the six parts and the slide where each starts). Slides 3 to 5 tell the story of an invented buyer (Amira) and an invented store (Best Deals), with photos from the demo data.
- Slide 9: the idea in four steps; a fifth press shows how a claim ends (resolved by both sides, decided by a moderator with a reason, or not answered).
- Slide 10: the two global use case diagrams exactly as in the report (Figures 2.1 and 2.2); each press zooms on one part (the actors, the outside systems, Authenticate, the store owner, the staff), and a box explains the links of that view.
- Slides 13 and 14: Scrum in this project (roles, the life of a sprint, the Definition of Done) and the calendar of the six sprints.
- Slide 15: the global data flow diagram. Slides 16 and 17: the path of one request (with the outbox pattern) and the 15 tools.
- Slide 20: the identity graph. Slides 21 and 22: the trust score (what one claim weighs, then independent groups, live). Slide 23: a real run of the image reader, then the 12 checks and the human decision. Slide 24: the project's own models.
- Slides 19, 25 and 27 walk through real screenshots of the website (`assets/shots/`, light and dark); slide 27 is the market (pay at the door, the "pay me first" warning).
- Slide 26: how private data is stored and who sees what.
- Cut on 26 November 2026 for the 20-minute limit (their facts moved to the slides above): the actors, the tools map, "the AI helps, a human decides", the Marché divider and drawn market, communities, the live demo (shown in the technical presentation), the project in numbers.
- PDF copy: open the file in Chrome, `Ctrl+P`, "Save as PDF", landscape, no margins, background graphics on.
- Files: `index.html` (slides), `deck.css`, `scenes.css`, `dfd.css`, `v5.css`, `v6.css`, `v7.css` (look), `deck.js` (engine), `assets/` (fonts, diagrams, screenshots).
- `TrustLinkTN-presentation.html` is the same deck in one self-contained file (rebuild it after a change: the script is in the session notes, or ask Claude).
- Helpers for the speaker: the bottom right corner shows one dot per step of the page and the title of the next slide; `P` gives a red pointer.
