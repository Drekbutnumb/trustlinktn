import csv
import statistics
import sys
from pathlib import Path

out = Path(sys.argv[1])
rows: dict[str, list[dict[str, str]]] = {}
for f in sorted(out.glob("run*_stats.csv")):
    with f.open(newline="") as fh:
        for r in csv.DictReader(fh):
            rows.setdefault(r["Name"], []).append(r)


def med(values: list[str]) -> float:
    return statistics.median(float(v) for v in values)


lines = [
    "| Route | Requests | Median ms | p95 ms | p99 ms | Req/s | Errors % |",
    "|---|---|---|---|---|---|---|",
]
for name, runs in rows.items():
    total = med([r["Request Count"] for r in runs])
    fails = med([r["Failure Count"] for r in runs])
    p50, p95, p99 = (med([r[k] for r in runs]) for k in ("50%", "95%", "99%"))
    rps = med([r["Requests/s"] for r in runs])
    errors = 100 * fails / total if total else 0
    lines.append(
        f"| {name} | {total:.0f} | {p50:.0f} | {p95:.0f} | {p99:.0f} | {rps:.1f} | {errors:.2f} |"
    )
text = "\n".join(lines)
(out / "summary.md").write_text(text + "\n", encoding="utf-8")
print(text)
