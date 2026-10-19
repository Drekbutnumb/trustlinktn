# Evidence benchmark cases

What `scripts/evidence_benchmark.py` runs. Results and what they changed: `docs/ai-benchmark.md`.

```
cd backend
uv run python scripts/evidence_benchmark.py                       # all 63 cases, writes the doc
uv run python scripts/evidence_benchmark.py --only french-1,reused  # a part, no doc
uv run python scripts/evidence_benchmark.py --db trustlink_bench_x --redis-db 12
```

The run recreates its own database (default `<POSTGRES_DB>_bench`) and wipes one Redis database
(default 13); the demo data is never touched. Files are drawn on the fly (`app/demo/art.py`) and
kept in memory.

- `cases.json` (written by each run, committed): the labelled set, one row per case: its kind,
  language, store, the amount claimed and the amount the receipt shows, the store the files show,
  the case it reuses, and `expected` (each check: true = should pass).
- `results.json` (written by each run, committed): what each check said, its detail code, the
  confidence, where the claim went (`fast_tracked`, `published_unverified`, `checked` = left for a
  moderator) and the start of the text the OCR read on each file.
