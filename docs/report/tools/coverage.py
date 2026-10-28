import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

ITEMS = [
    ("R1", "cover; front matter; sec:c1-host", "done", "names, dates, legal form, year of creation, team, logo: your data"),
    ("R2", "cover", "done", "academic year 2025/2026 to confirm"),
    ("R3", "toc:General Introduction; toc:General Conclusion", "done", ""),
    ("R4", "sec:c1-problem; toc:General Conclusion", "done", ""),
    ("R5", "sec:c1-ai-assistant", "done", "your hand-written share: your data"),
    ("R6", "tab:c2-nfr; sec:c2-class", "done", ""),
    ("R7", "sec:c2-operations", "done", ""),
    ("R8", "sec:c1-modules; tab:c2-nfr; fig:c2-deployment-prod", "done", ""),
    ("R9", "sec:c1-methodology; tab:c2-nfr; sec:c2-operations", "done", ""),
    ("R10", "sec:c1-solution; sec:c2-functional; sec:c4-sprint4", "done", ""),
    ("R11", "sec:c1-solution; tab:c4-tiers; fig:c4-state-public", "done", ""),
    ("R12", "tab:c1-existing-comparison", "done", ""),
    ("R13", "tab:c2-nfr; tab:c3-td-review; tab:c4-checks", "done", ""),
    ("R14", "sec:c4-sprint4; toc:General Conclusion", "done", ""),
    ("R15", "fig:c2-class-trust; tab:c4-tiers; toc:General Conclusion", "done", ""),
    ("R16", "sec:c1-solution; sec:c2-functional; fig:c3-usecase2; fig:c4-usecase-s3", "done", "only a documented reason is given (story 2.10)"),
    ("R17", "tab:c2-backlog; tab:c3-backlog1; tab:c4-backlog-s3; tab:c5-s5-backlog", "done", "one actor per story everywhere"),
    ("R18", "sec:c1-dod; sec:c2-sprints", "done", ""),
    ("R19", "tab:c2-scale", "done", ""),
    ("R20", "tab:c3-td-review; fig:c3-seq-review", "done", "justified, code unchanged"),
    ("R21", "sec:c1-dod", "done", "supervisors' names: your data"),
    ("R22", "tab:c2-sprints; fig:c2-gantt", "done", "no documented reason for the lengths exists, so the text says so"),
    ("R23", "sec:c2-sprints; tab:c3-tasks1; sec:c3-review1; tab:c3-tasks2; sec:c3-review2; tab:c4-tasks-s3; sec:c4-review-s3; tab:c4-tasks-s4; sec:c4-review-s4; tab:c5-s5-tasks; sec:c5-s5-review; tab:c5-s6-tasks; sec:c5-s6-review", "done", ""),
    ("R24", "tab:c1-agile-waterfall", "done", ""),
    ("R25", "tab:c2-backlog; tab:c5-s5-backlog", "done", ""),
    ("R26", "fig:c2-uc-trust; fig:c2-uc-commerce; tab:c4-td-fasttrack", "done", ""),
    ("R27", "fig:c3-class-identity; fig:c3-class-claims; fig:c4-class-s3; fig:c4-class-s4; fig:c5-s5-class-commerce; fig:c5-s6-class-community", "done", ""),
    ("R28", "fig:c2-class-trust; fig:c2-class-commerce", "done", ""),
    ("R29", "tab:c2-tools", "done", ""),
    ("R30", "sec:c1-context", "done", "no reliable figure for the volume of informal commerce: stated"),
    ("R31", "toc:General Conclusion", "done", ""),
    ("R32", "sec:c1-existing; tab:c1-existing-comparison", "done", ""),
    ("R33", "tab:c1-existing-comparison", "done", "a judgment, the text says so"),
    ("R34", "sec:c1-related", "done", ""),
    ("R35", "sec:c1-related", "no change", "answered by R34"),
    ("R36", "sec:c1-legal; sec:c2-legal", "done", ""),
    ("R37", "sec:c1-business; tab:c1-costs", "done", "KPI target values: your data"),
    ("R38", "tab:c4-bench", "done", ""),
    ("R39", "sec:c2-operations; tab:c2-nfr", "done", ""),
    ("R40", "app:sus", "for you", "run the SUS test with at least 5 people; results stay a placeholder"),
    ("R41", "toc:List of Acronyms", "done", ""),
    ("R42", "toc:Glossary of the Interface Labels", "done", "English first, French second (your request)"),
    ("R43", "tab:appx-params", "done", ""),
    ("R44", "tab:c2-nfr", "done", ""),
    ("R45", "app:impl", "done", ""),
    ("R46", "whole report", "done", ""),
    ("R47", "whole report", "done", ""),
    ("R48", "-", "no change", "checked against the school's model"),
    ("R49", "tab:c2-backlog; app:sus; app:bench; app:params", "done", "the full backlog is in Chapter 2 (your request of 28 October)"),
    ("D-1.3", "fig:c1-scrum-process", "done", ""),
    ("D-2.1", "fig:c2-uc-trust", "done", ""),
    ("D-2.2", "fig:c2-uc-commerce", "done", ""),
    ("D-2.3", "fig:c2-gantt", "done", "a) dates: your data; c) phases not drawn: no document dates them; d) no baseline was kept"),
    ("D-2.4", "fig:c2-class-trust", "done", ""),
    ("D-2.5", "fig:c2-class-commerce", "done", ""),
    ("D-2.6", "fig:c2-deployment; fig:c2-deployment-prod", "done", ""),
    ("D-3.1", "fig:c3-usecase1", "done", "staff parts of b) and d): deferred (your decision)"),
    ("D-3.2", "fig:c3-seq-signup", "done", ""),
    ("D-3.3", "fig:c3-seq-staff-signin", "deferred", "waits for the new staff sign-in (your decision)"),
    ("D-3.4", "fig:c3-seq-ownership; fig:c3-seq-screenshot", "done", "d) owner notice only after a moderator's decision: true to the code"),
    ("D-3.5", "fig:c3-class-identity", "done", ""),
    ("D-3.10", "fig:c3-usecase2", "done", ""),
    ("D-3.11", "fig:c3-seq-file", "done", ""),
    ("D-3.12", "fig:c3-seq-review", "done", ""),
    ("D-3.13", "fig:c3-class-claims", "done", ""),
    ("D-3.14", "fig:c3-state-claim", "done", ""),
    ("D-4.1", "fig:c4-usecase-s3", "done", ""),
    ("D-4.2", "fig:c4-seq-store", "done", ""),
    ("D-4.3", "fig:c4-seq-buyer", "done", ""),
    ("D-4.4", "fig:c4-class-s3", "done", ""),
    ("D-4.5", "fig:c4-state-public", "done", ""),
    ("D-4.11", "fig:c4-usecase-s4", "done", ""),
    ("D-4.12", "fig:c4-seq-fasttrack; fig:c4-seq-final", "done", ""),
    ("D-4.13", "fig:c4-seq-assistant", "done", ""),
    ("D-4.14", "fig:c4-class-s4", "done", "a) and e) not applied: false to the code (model kept as text; no 'confirmed by' field)"),
    ("D-5.1", "fig:c5-s5-usecase", "done", ""),
    ("D-5.2", "fig:c5-s5-seq-order", "done", ""),
    ("D-5.3", "fig:c5-s5-seq-message", "done", ""),
    ("D-5.4", "fig:c5-s5-class-commerce", "done", ""),
    ("D-5.5", "fig:c5-s5-state-order", "done", "e) the contest is a note: in the code it adds an order event, not a state"),
    ("D-5.11", "fig:c5-s6-usecase", "done", ""),
    ("D-5.12", "fig:c5-s6-seq-post", "done", ""),
    ("D-5.13", "fig:c5-s6-seq-recorder", "done", ""),
    ("D-5.14", "fig:c5-s6-class-community", "done", ""),
    ("DC1", "sec:c2-usecases", "done", ""),
    ("DC2", "sec:c2-actors", "done", ""),
    ("DC3", "sec:c2-functional", "done", ""),
    ("DC4", "app:physical", "done", ""),
    ("DC5", "fig:c2-class-trust; fig:c3-class-identity; fig:c4-class-s3; fig:c5-s5-class-commerce", "done", ""),
    ("DC6", "fig:c3-seq-file; fig:c4-seq-fasttrack; fig:c5-s6-seq-post", "done", ""),
    ("DC7", "fig:c3-state-claim; fig:c4-state-public; fig:c5-s5-state-order", "done", ""),
    ("DC8", "fig:c3-class-identity; fig:c5-s6-class-community", "done", ""),
    ("F1", "all diagrams", "done", ""),
    ("F2", "fig:c5-s5-seq-order; fig:c5-s6-seq-post", "done", ""),
    ("F3", "sec:c2-actors", "done", ""),
]


def pages():
    aux = (ROOT / "main.aux").read_text(encoding="utf-8")
    labels = {m.group(1): m.group(2) for m in re.finditer(r"\\newlabel\{([^}]*)\}\{\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}\{([^}]*)\}", aux)}
    toc = (ROOT / "main.toc").read_text(encoding="utf-8")
    for m in re.finditer(r"\\contentsline \{chapter\}\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}\{([^}]*)\}", toc):
        labels["toc:" + m.group(1).strip()] = m.group(2)
    labels["cover"] = "cover"
    return labels


def main():
    lab = pages()
    out = ["| Item | Where (page) | Status | Note |", "|---|---|---|---|"]
    missing = []
    for item, where, status, note in ITEMS:
        parts = []
        for w in [x.strip() for x in where.split(";")]:
            if w in ("-", "whole report", "all diagrams", "front matter"):
                parts.append(w)
            elif w in lab:
                parts.append("cover" if lab[w] == "cover" else f"p. {lab[w]}")
            else:
                missing.append(w)
                parts.append(f"{w}?")
        seen = []
        for p in parts:
            if p not in seen:
                seen.append(p)
        out.append(f"| {item} | {', '.join(seen)} | {status} | {note} |")
    text = "\n".join(out) + "\n"
    Path(sys.argv[1]).write_text(text, encoding="utf-8", newline="\n")
    print(f"{len(ITEMS)} items; unknown labels: {missing}")


if __name__ == "__main__":
    main()
