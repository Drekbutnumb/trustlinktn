# Creative direction for the defence deck (advice from Fable, 26 November 2026)

Advice only: nothing in the deck was changed by this report. Numbers below come from the deck's slides and notes, `docs/project-context.md` and `CLAUDE.md`.

## 0. Check these before anything else

- **The talk is too long.** The speaker notes hold about 3,130 words and about 107 presses: at 115-125 words a minute that is 25-27 minutes, not 20. About 800 words must go.
- **The store's side is never answered.** Slide 4 says the honest store loses money on a refused parcel; no main slide shows the answer (a verified store checks a buyer and gets a buyer report). The project is two-sided, the deck is one-sided after slide 7.
- **Numbers to settle:**
  - Slide 23 shows "130 ms" and also "686 → 304 ms per image": a jury will ask which is true.
  - Slide 23 says "12 checks". The code now has 14 named checks (`backend/app/services/ai/checks.py`); the report probably says 12. Decide which number you defend.
  - Slide 21 uses 0.6 for "the store answered"; the outcomes table has 0.3 (contradicting evidence) and 1.0 (not contradicted).
  - Slide 11 says "8 rules in total" but shows 4.
  - Slide 17 says "542 operations on 473 paths"; the API file changed since, recount if asked.
  - The test count is dated 20 October; the code changed after that.

## 1. Critique of the current deck

**Five weakest slides**
1. Slide 17, "15 tools, all free and open": fifteen cards, no press, 139 words; a list read aloud, and slide 16 already names the stack.
2. Slide 13, "Scrum, adapted to one developer": roles, a six-step loop and a five-part Definition of Done on one static screen, 148 words, over a minute that proves nothing about the product.
3. Slide 10, "Global use case diagrams": two report figures with a text box, 6 presses, 160 words; unreadable at jury distance.
4. Slide 34, "What this project taught me": four generic phrases; weakens the ending.
5. Slide 25, "Behind the scenes": the moderator is the core of the project and gets 40 words and one press.
Also weak: slide 2 (the plan costs 20 seconds), slide 36 (the last image is four counters, not the idea).

**Five strongest slides**
1. Slide 22, "Ten friends = one voice": live, keyboard-driven, the real formula; the only slide where the jury sees the algorithm react.
2. Slide 5, "Nobody can prove anything": the comment chaos and the rename state the whole problem.
3. Slide 23, "The machine reads the proof": a real run, real boxes, "0 data sent outside".
4. Slide 26, "Private data stays private": HMAC plus AES-GCM with a key id, "what a thief would read".
5. Slides 3-4, Amira's story.
Also good: slide 20 (identity graph), slide 15 (data flow diagram).

**Pacing for 20 minutes**

| Part | Now (words) | Target | Action |
|---|---|---|---|
| Opening (1-2) | 76 | 0:30 | Say the plan in 8 seconds |
| 1 Context (3-7) | 308 | 3:00 | Good as it is |
| 2 Solution (8-11) | 396 | 3:00 | Slide 10 down to 1-2 presses; add the store's side |
| 3 Design (12-17) | 728 | 3:00 | Merge 13 into 14; move 17 to backup (about 250 words saved) |
| 4 Built (18-27) | 1,148 | 7:00 | Slide 24 down to about 120 words; merge 25 into 19 |
| 5 Validation (28-30) | 225 | 2:00 | Too short for its value; add a "rule to test" slide |
| 6 Conclusion (31-36) | 245 | 1:30 | Cut slide 34 |

Part 3 (process) gets three times the time of Part 5 (proof it works); a jury weighs them the other way.

**Story arc**: problem → idea works; slide 10 breaks the story; Parts 3-4 are a catalogue, Amira disappears after slide 9; the conclusion does not come back to Amira.

**What a jury will remember**: "Ten friends = one voice", the phone number split in two, 7,822 tests and 10,140 users on one laptop, "a human decides, not the AI". Not the tools, the Scrum loop or the use cases.

**What is missing**: the seller-to-buyer flow (buyer report, watermarked and logged); a clear hand-over moment to the live demo; the three public states (Non vérifié, Revue finale, Vérifié par un modérateur, the first two weigh 0); a threat model (the eight attacks and counters of project-context section 4, now only in the Q&A backup); communities and the phone app; a data model view (140 tables). No sourced figure for the size of the problem: do not invent one.

## 2. Slide concepts per part

### Part 1 · Context
- **1A "The parcel that lies"** (replaces 4): a CSS 3D parcel unfolds; ordered vs received photos compared with a red pixel difference; the chat turns into "You can no longer message this account."; the mirror half shows the store's refused parcel, "delivery paid × 2". Trick: preserve-3d hinges, live pixel diff (works in the single file; static fallback).
- **1B "The rumour pile"** (replaces 5): the six real comments fall as rigid cards (Verlet physics, fixed seed), pass through three sieves (No proof, No right to answer, No memory) and none stays; the handle morphs to the new name and the pile is swept off.
- **1C "Four rings, one closed"** (replaces 6): each existing solution is a ring of four arcs, full/half/empty as in slide 6; the TrustLinkTN ring closes 4/4.
- **1D "The seller changes lane"** (strengthens 6): four platform lanes; the seller jumps lanes and complaints cannot cross; a red thread links the positions (preview of the identity graph).
- **1E "Two ropes that fall"** (replaces 7): buyer and store each throw a rope with their fear; both fall short; the question appears with three empty planks that Part 2 fills.

### Part 2 · Solution
- **2A "The claim's metro map"** (strengthens 9): the real lifecycle states as a metro line, including "unanswered" and a late reply bending the track back to "disputed".
- **2B "What a fact weighs"** (new, after 9): outcomes drop on a 0-1 scale with their real weights; "settling weighs five times less than silence". Settle the 0.6 vs 0.3 question first.
- **2C "Three states, one needle"** (new): Non vérifié (weight 0) → Revue finale (AI fast-track, weight 0) → moderator stamp, and only then the needle moves. "The AI never blocks, hides, dismisses or judges."
- **2D "The other side of the card"** (new, fixes the missing store side): buyer → store public thread; 3D flip to store → buyer, private; the buyer report builds field by field; reporter identity, evidence and dismissed claims stay empty; a "logged" watermark.
- **2E "One proof, four viewers"** (strengthens 11): the original goes to the reporter, to the reported side only after moderator approval, to staff with a journal line; everyone else gets the masked copy after a second gate.
- **2F "The form says no"** (strengthens 11): a post field refuses a label word and a phone number live (real regex), accepts a factual sentence; lists the five places where it runs. Use neutral demo words.

### Part 3 · Design
- **3A "71 tiles"** (replaces 13 and 14): 71 squares by sprint (10, 14, 14, 11, 12, 10), then into MoSCoW blocks (32/30/9), then onto the 22-week calendar; roles and Definition of Done as a frame. Removes a whole slide.
- **3B "The Done gates"** (replaces 13): a story token runs the sprint loop and bounces off the "linter and tests: exit code 0" gate until it passes.
- **3C "Exploded building"** (replaces 16): four isometric floors; the claim and its job lock together "same step"; the worker goes dark, the job stays lit, the worker returns and takes it.
- **3D "The diagram with a camera"** (replaces 15): the camera flies to one flow per press, then pulls back to all seven.
- **3E "542 dots"** (replaces 17): every API operation is a dot, clustered by module (counts extracted from the API file, recount first).
- **3F "A wrong call cannot compile"** (strengthens 17): a server field is renamed, the change flows through the spec, the TypeScript client line turns red.

### Part 4 · What was built
- **4A "The curve you cannot climb alone"** (strengthens 22): the score curve drawn large; friends grow a blob but the marker stays; independent groups climb the curve; "Corroborés needs 2 independent groups, a score of 40 and a moderator".
- **4B "The narrowing beam"** (replaces 21): a ribbon narrows through five apertures, 1.00 → 0.60 → 0.42 → 0.25 → 0.13, then the 365-day half-life curve.
- **4C "A photo's fingerprint, computed here"** (strengthens 20): a real photo becomes 32×32 grey, 8×8, 64 bits; a recompressed copy gives a small distance, another photo a large one; "a match only suggests". A real DCT in the slide.
- **4D "Masked before your eyes"** (strengthens 23 and 26): the 13 OCR boxes, the ones with a number or a name turn red and pixelate, the copy waits for the moderator's "masking confirmed" before going public.
- **4E "Student, teacher, and the night"** (strengthens 24): confident claims answered locally, uncertain ones go to the teacher; a provider fails and the stream reroutes Gemini → Groq → OpenRouter; a new version is activated only if its holdout score does not drop. No percentages.
- **4F "The checks as lock pins"** (strengthens 23): one pin per named check; at 0.9 with every required pin up the claim reaches Revue finale (weight 0); a failed pin does not refuse, it waits for a moderator.

### Part 5 · Validation
- **5A "Rule to test"** (new): each hard rule wired to its real test files (names extracted from `backend/tests/`).
- **5B "Break a rule on stage"** (new): replay of a real recorded run: remove the "photo required" line, tests go red, restore, green. Only if recorded for real.
- **5C "What 93 ms feels like"** (strengthens 30): a pad lights exactly 93 ms after the key; then the counters 4,997 requests a second and 0 errors in 1,868,214.
- **5D "78 stop at the door"** (strengthens 30): of 100 requests, 78 are answered at the edge, 22 reach the server (from the slide's notes).
- **5E "Eight attacks, eight answers"** (new): the eight attacks of the anti-abuse table, each stopped by its named counter.

### Part 6 · Conclusion
- **6A "Amira, again"** (replaces 32): two synced film strips, the old story in grey and the same days with TrustLinkTN, ending with the record surviving the rename.
- **6B "Promised, delivered"** (replaces 33): each objective of the proposal wired to what delivers it; five extras arrive from outside.
- **6C "Three decisions I would defend"** (replaces 34): rules before screens; the job written in the same step as the data; a score no one can read as a number. Each with the cost and the gain.
- **6D "From today to tomorrow"** (replaces 35): a perspective camera move lines each limit up with its next step.
- **6E "The dots become the mark"** (replaces 36): the 7,822 test dots form the TrustLinkTN mark; only "Facts only. A human decides." and the Arabic line remain.

## 3. Cross-deck ideas
- **One proof token**: Amira's photo of the wrong item, a small framed thumbnail living outside the slides, follows the whole talk: taken (3), missing (5), attached (9), travelling (15-16), fingerprinted (20), weighed (21), read (23), masked (26), surrounded by tests (29), stamped "Vérifié par un modérateur" at the end. Built with one fixed element and a small script that looks for a `[data-token]` anchor on the active slide; no change to deck.js.
- **Signature transitions**: one red scan line sweeps each part divider; the big part number morphs into the next; each divider keeps "Proof. Both sides. A human. A fact." and lights the word this part proves.
- **Opening hook (10 seconds)**: before the title, one grey bubble: "You can no longer message this account." Say: "65 dinars paid. This is the last message Amira got. Who can she tell?" Then the title.
- **Closing**: end on the token being stamped, "Facts only. A human decides." and the Arabic line; say thank you over that image, then hand over to the demo.
- **Safety**: a final-state render per press for reduced motion; canvases read colours from the theme and redraw on light/dark; physics with a fixed seed so rehearsal and defence look the same.

## 4. Top 8 picks
1. The proof token: turns 37 slides into one story.
2. 2D "The other side of the card": closes the biggest hole (the store's side).
3. 2C "Three states, one needle": the AI changes nothing until a human signs.
4. 4C "A photo's fingerprint, computed here": a real algorithm runs on stage.
5. 4A "The curve you cannot climb alone": upgrades the best slide.
6. 4D "Masked before your eyes": privacy on the real OCR boxes.
7. 5E "Eight attacks, eight answers": validation about threats, not only counts.
8. The cold open plus 6A "Amira, again": hooks in 10 seconds and closes the loop.
Next: 3A "71 tiles", 5C "What 93 ms feels like", 2B "What a fact weighs".
