# Evidence benchmark: the checks and the fast-track, measured

*2026-10-19. Improvement 7 ("Measure the evidence pipeline"). Script:
`backend/scripts/evidence_benchmark.py`; labelled set: `backend/benchmarks/evidence/cases.json`;
last results, case by case: `backend/benchmarks/evidence/results.json`.*

> **These are drawn screenshots**, made with the demo seed's drawing functions (`app/demo/art.py`),
> not real evidence: clean fonts, no emoji, no photo of a screen, no blur. They measure what the
> rules do with what the OCR reads; they do not measure how the OCR copes with real phone
> screenshots (see `docs/ocr-benchmark.md`). **Real anonymised cases are for you to add** as more
> rows of the same kind; until then, read these numbers as "the checks behave as designed on
> clean input", not as accuracy in the field.

## What is measured

Each case is one claim *Payé, rien reçu* (`paid_not_received`) against an invented store, filed
by its own reporter (an account 120 days old, no strike), with two files: a WhatsApp-like chat
with the store and a payment screenshot (D17 or Flouci). The case runs through **the real code**,
nothing mocked except the file storage (in memory):

1. `evidence_processing.process_evidence`: EXIF, pHash, image index, **RapidOCR** (the default
   engine, `OCR_ENGINE=rapid`), the signs inside the picture (`forensics@v1`: the clock, the
   error level of each line read, the screen size), the masking proposals;
2. `ClaimsService.file_claim`: the claim as the claim window files it;
3. `fasttrack.analyze_claim`: the twelve checks (`checks@v3`), the confidence, the fast-track rule
   and, when it applies, the publication as *Revue finale* or *Non vérifié*; then the brief.

No AI key is set (as in the demo), so no external model reads the files and the router keeps
every decision local.

**72 cases** = 8 kinds × 3 languages of the chat × 3 stores:

| kind | what the case is built with | the check that should see it |
| --- | --- | --- |
| genuine | the chat and the receipt of the claim, nothing changed | none (every check should pass) |
| wrong_amount | the claim gives about twice the amount the receipt shows | `amount_in_evidence` |
| wrong_store | the files show another store than the one reported | `target_in_evidence` |
| edited_meta | the receipt's amount repainted in an editor app that writes its name in the EXIF (Snapseed, PicsArt, Photoshop Express) | `no_edit_signs`, `screenshot_signs` |
| edited_clean | the same repainting saved without any metadata | `no_edit_signs`, `screenshot_signs` |
| edited_forwarded | the receipt as received through WhatsApp (already compressed, quality 72), its amount repainted, saved again without any metadata (added 2026-10-20) | `no_edit_signs`, `screenshot_signs` |
| reused_file | another reporter's receipt, the same file | `evidence_not_reused` |
| reused_copy | another reporter's receipt, resized and recompressed (as after a WhatsApp forward) | `evidence_not_reused` |

Languages of the chat: **Derja in Arabizi** ("Ab3ath 89 DT 3al D17"), **French**, **Arabic
script** (shaped and laid out right to left as a phone shows it). The claim's own text is in the
same language. Every case expects *its* checks to fail and every other check to pass; a forged
case should never reach *Revue finale*.

Run it again: `cd backend && uv run python scripts/evidence_benchmark.py` (it recreates the
database `<POSTGRES_DB>_bench`, wipes Redis database 13, writes `cases.json`, `results.json` and
the block below; `--db`, `--redis-db`, `--only french-1,reused` for a part, without the doc).
On an idle machine (Ryzen 7 5800X, CPU only) the 72 cases take about 90 s, about 1.3 s each. The numbers do not
depend on the time: every run gives the same tables.

## Results

<!-- results:start -->

*Run of 2026-10-20: 72 cases, OCR engine `rapid`, checks `checks@v3`, external AI off (no provider key), 91 s in all (1.3 s per case: drawing, the full evidence processing, filing, checks and the fast-track rule).*

### Confusion per check

A *problem* is what the case was built with (the wrong amount, another store, an edit, a reused file). **caught** = the check failed on a case with that problem, **missed** = it passed; **false alarm** = it failed on a case without that problem, **clean pass** = it passed. *not run* = the check could not run (it gives no opinion).

| check | caught | missed | false alarm | clean pass | not run | precision | recall | clean cases passed |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `target_in_evidence` | 9 | 0 | 0 | 63 | 0 | 100% | 100% | 100% |
| `required_evidence` | 0 | 0 | 0 | 72 | 0 | - | - | 100% |
| `evidence_not_reused` | 18 | 0 | 0 | 54 | 0 | 100% | 100% | 100% |
| `reporter_in_good_standing` | 0 | 0 | 0 | 72 | 0 | - | - | 100% |
| `facts_only_wording` | 0 | 0 | 0 | 72 | 0 | - | - | 100% |
| `dates_consistent` | 0 | 0 | 0 | 72 | 0 | - | - | 100% |
| `amount_in_evidence` | 9 | 0 | 0 | 63 | 0 | 100% | 100% | 100% |
| `no_edit_signs` | 9 | 18 | 0 | 45 | 0 | 100% | 33% | 100% |
| `type_confident` | 0 | 0 | 0 | 72 | 0 | - | - | 100% |
| `screenshot_signs` | 0 | 27 | 0 | 45 | 0 | - | 0% | 100% |
| `no_instruction_text` | 0 | 0 | 0 | 72 | 0 | - | - | 100% |
| `filed_after_being_reported` | 0 | 0 | 0 | 0 | 72 | - | - | - |

### Right answers per language

Share of cases where the check gave the expected answer (cases where it ran).

| check | Derja (Arabizi) | French | Arabic script |
| --- | --- | --- | --- |
| `target_in_evidence` | 24/24 | 24/24 | 24/24 |
| `required_evidence` | 24/24 | 24/24 | 24/24 |
| `evidence_not_reused` | 24/24 | 24/24 | 24/24 |
| `reporter_in_good_standing` | 24/24 | 24/24 | 24/24 |
| `facts_only_wording` | 24/24 | 24/24 | 24/24 |
| `dates_consistent` | 24/24 | 24/24 | 24/24 |
| `amount_in_evidence` | 24/24 | 24/24 | 24/24 |
| `no_edit_signs` | 18/24 | 18/24 | 18/24 |
| `type_confident` | 24/24 | 24/24 | 24/24 |
| `screenshot_signs` | 15/24 | 15/24 | 15/24 |
| `no_instruction_text` | 24/24 | 24/24 | 24/24 |
| `filed_after_being_reported` | - | - | - |

### Where each case went (fast-track rule)

| case | cases | Revue finale (fast-tracked) | Non vérifié (published) | left for a moderator |
| --- | --- | --- | --- | --- |
| genuine | 9 | 9 | 0 | 0 |
| wrong_amount | 9 | 0 | 9 | 0 |
| wrong_store | 9 | 0 | 0 | 9 |
| edited_meta | 9 | 0 | 9 | 0 |
| edited_clean | 9 | 9 | 0 | 0 |
| edited_forwarded | 9 | 9 | 0 | 0 |
| reused_file | 9 | 0 | 0 | 9 |
| reused_copy | 9 | 0 | 0 | 9 |

**Fast-track precision: 33%** (9 of the 27 fast-tracked cases are genuine). **18 of the 63 forged cases reached Revue finale**; 9 of the 9 genuine cases did. 27 forged cases were kept for a moderator (not published at all).

### The same cases under other settings (the fast-track rule run again, nothing saved)

| settings | genuine fast-tracked | forged fast-tracked |
| --- | --- | --- |
| today's settings | 9 | 18 |
| no blocking checks (the rule before this benchmark) | 9 | 36 |
| threshold 0.95, no blocking checks | 9 | 18 |

### The sign "line compressed differently" under other factors (nothing saved)

The same error levels of every line read in the files, the rule run again with another `forensics_ela_factor` (a line is odd when its level is over the factor times the median of its file, and over `forensics_ela_min_level`).

| factor | edited_meta caught | edited_clean caught | edited_forwarded caught | false alarms |
| --- | --- | --- | --- | --- |
| 2.5 (today) | 0/9 | 0/9 | 0/9 | 0/45 |
| 2.0 | 0/9 | 0/9 | 6/9 | 0/45 |
| 1.8 | 0/9 | 0/9 | 9/9 | 0/45 |
| 1.5 | 0/9 | 0/9 | 9/9 | 0/45 |

<!-- results:end -->

## What the benchmark changed

The **first run** (same 63 cases, code before this benchmark) found two problems:

1. **`evidence_not_reused` flagged 44 of the 45 clean cases** ("same picture"; 2% of clean cases
   passed, precision 29%). Two payment screenshots of one app share their layout: their pHash
   differs by 2 bits, under the 6-bit limit, even with other amounts, references, dates and
   names. So, as soon as any other reporter had filed a D17 receipt, every new genuine claim
   with a D17 receipt lost a required check: **only 1 of the 9 genuine cases reached *Revue
   finale***; the others stayed private for a moderator. The "0 of 54 forged cases" of that run
   was the same over-blocking, not a strength.
   **Fix** (`app/services/ai/same_picture.py`): two near-identical pictures are one picture
   only if the numbers read on them agree: the digit groups of 3 or more digits (amounts,
   references, dates, times) of the smaller set are at least 60% in the other
   (`ai_reuse_min_number_overlap` 0.6, from `ai_reuse_min_numbers` 2 numbers on each side;
   with fewer numbers, as on a photo, the pHash alone decides, as before). The database
   pre-selects the near pictures that share a number, so a common layout cannot hide the copy
   among hundreds of look-alikes. A forwarded copy keeps all its numbers (100% shared); the
   same receipt with the amount changed keeps 3 of 4 (75%); two receipts of one app share
   none; two chats with one store, one price and one day share 50% and stay apart.
2. **A failed amount or edit-sign check did not stop the fast-track**: it removes 1.0 of 13.5
   weight, so the confidence stays at 0.93, above the 0.9 threshold. With the reuse fix alone,
   **27 of the 54 forged cases reached *Revue finale*** (all wrong amounts, all edits), and the
   fast-track precision was 25% (9 genuine of the 36 fast-tracked; the row "no blocking checks"
   of the table above).
   **Fix** (`fasttrack.decide`, setting `ai_fast_track_blocking_checks`, default
   `["amount_in_evidence", "no_edit_signs"]`): a listed check that *failed* stops the
   fast-track; one that could not run (a claim without an amount, no processed image) does
   not. Such a claim is still published as *Non vérifié* (weight 0) when the five required
   checks pass, as before; the moderator sees the failed line. Set the list to `[]` to get the
   old rule back.

**What is left (run of 2026-10-20, after improvement 9).** The signs inside the picture
(`screenshot_signs`) saw none of the 27 edits at today's factor (`forensics_ela_factor` 2.5).
On the 9 edits of a forwarded receipt, the repainted line is the most compressed-looking line
of its file (for example 4.1 against a median of 2.1, a factor of 1.95), under the 2.5 asked;
at 1.8 all 9 are seen, with no false alarm on the 45 cases without an edit (the last table).
The 18 edits of a receipt saved again at its own quality leave nothing the error level can see,
at any factor. The default stays 2.5: a factor tuned on the set that measures it would prove
nothing, and these drawn screenshots are cleaner than real ones (photos, emoji and coloured
buttons raise both the median and the odd lines). Lowering it waits for real anonymised
screenshots (`docs/open-questions.md`). So the edits without metadata are the forged cases
that reach *Revue finale*: **18 of the 63** (fast-track precision **33%**). *Revue finale* has
no weight: a moderator confirms or pulls back every fast-tracked claim, and the moderator's
evidence view shows the error-level map and the level of each line of every picture, with or
without a sign.

## Moderators' verdicts on each finding (the live measure)

The benchmark measures generated cases; the real measure comes from the moderators. In every
case (`/moderation/claims/<id>`), each check line of **Vérifications automatiques** and each
item of the **Synthèse des faits** (differences, missing evidence, questions, what each file shows
or does not show) has two buttons, **Juste** and **Faux** (pressing the chosen one again takes it
back). A verdict:

- is stored as AI feedback (`ai_feedback`, signal `finding_verdict`, with the finding, its kind,
  what the check said, the checks or brief version and who judged), audited
  (`ai_finding.verdict`), history kept, the latest verdict per finding counts;
- **never changes the claim**, its public state, its outcome or the trust score;
- is refused to a party of the claim (`conflict_of_interest`) and to anyone who is not staff;
- feeds **Modération › IA › Vue d'ensemble › Justesse des constats de l'IA**: per kind of finding
  (each check in the state it was judged in, each brief item code), the Juste and Faux counts and
  the share judged right, over 30, 90 or 365 days (`GET /api/v1/ai/admin/findings`);
- is a **training signal**: a *Juste* on the claim-type line makes the type the model read a
  gold label for the claim-type model at its next training (`training.gold_labels`); a later
  *Faux* or a taken-back verdict removes it; a moderator's own classification of the claim
  still wins.
