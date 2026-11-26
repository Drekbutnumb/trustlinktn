import ast
import json
import os
import re
import shutil
import subprocess
from collections import defaultdict
from pathlib import Path

HERE = Path(__file__).resolve().parent
API_PATH = re.compile(r"""["'`](/api/v1/[^"'`\s]*)["'`]""")
TS_EXPORT = re.compile(r"^export\s+(?:default\s+)?(?:async\s+)?(?:function|const|class|type|interface|enum)\s+(\w+)", re.MULTILINE)
TS_REEXPORT = re.compile(r"^export\s+\{([^}]*)\}", re.MULTILINE)
FEATURE_IMPORT = re.compile(r"""from\s+["']@/features/([\w-]+)""")
PY_APP_IMPORT = re.compile(r"^\s*(?:from\s+app\.([\w.]+)\s+import\s+([\w, ()]+)|import\s+app\.([\w.]+))", re.MULTILINE)
CODE_EXT = {".py", ".ts", ".tsx", ".sh", ".ps1", ".cmd", ".mjs", ".js"}


def notes() -> dict:
    return json.loads((HERE / "notes.json").read_text(encoding="utf-8"))


def git(root: Path, *args: str) -> str:
    try:
        return subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True, check=True, timeout=60).stdout
    except (subprocess.SubprocessError, FileNotFoundError):
        return ""


def backend_python(root: Path) -> list[str]:
    env = os.environ.get("ATLAS_PYTHON")
    if env:
        return [env]
    venv = root / "backend" / ".venv" / "bin" / "python"
    if venv.exists():
        return [str(venv)]
    uv = shutil.which("uv")
    if uv:
        return [uv, "run", "--directory", str(root / "backend"), "--frozen", "python"]
    raise SystemExit("No backend Python: run 'uv sync' in backend/ or set ATLAS_PYTHON.")


def introspect(root: Path) -> dict:
    cmd = [*backend_python(root), "-I", str(HERE / "introspect.py"), str(root / "backend")]
    proc = subprocess.run(cmd, capture_output=True, text=True, timeout=300, check=False, cwd=str(root / "backend"))
    if proc.returncode != 0:
        tail = "\n".join(proc.stderr.strip().splitlines()[-8:])
        raise SystemExit(f"Reading the backend failed:\n{tail}")
    return json.loads(proc.stdout)


def labels_for(text: str, topics: dict[str, list[str]]) -> list[str]:
    low = text.lower()
    tokens = [t for t in re.split(r"[^a-z0-9]+", low) if t]
    found = []
    for topic, words in topics.items():
        for w in words:
            if "-" in w or "_" in w:
                hit = w in low
            elif len(w) <= 3:
                hit = w in tokens
            else:
                hit = any(t.startswith(w) for t in tokens)
            if hit:
                found.append(f"topic:{topic}")
                break
    return found


def area_of(path: str) -> str:
    head = path.split("/", 1)[0]
    return {"backend": "backend", "frontend": "website", "mobile": "mobile", "scripts": "scripts", "docs": "docs", "tools": "tools"}.get(
        head, "root"
    )


def read(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8")
    except (UnicodeDecodeError, OSError):
        return ""


def walk_files(base: Path, skip: set[str]):
    for dirpath, dirnames, filenames in os.walk(base):
        dirnames[:] = sorted(d for d in dirnames if d not in skip and not d.startswith("."))
        for f in sorted(filenames):
            yield Path(dirpath) / f


def py_defines(text: str) -> list[str]:
    try:
        tree = ast.parse(text)
    except SyntaxError:
        return []
    return [
        n.name for n in tree.body if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and not n.name.startswith("_")
    ]


def ts_exports(text: str) -> list[str]:
    names = TS_EXPORT.findall(text)
    for group in TS_REEXPORT.findall(text):
        for part in group.split(","):
            part = part.strip().removeprefix("type ").strip()
            if part:
                names.append(part.split(" as ")[-1].strip())
    return names


def py_module(rel: str) -> str:
    return rel.removeprefix("backend/").removesuffix(".py").removesuffix("/__init__").replace("/", ".")


def backend_test_index(root: Path, skip: set[str]) -> dict[str, list[str]]:
    index = defaultdict(set)
    tests = root / "backend" / "tests"
    for f in walk_files(tests, skip):
        if f.suffix != ".py" or not f.name.startswith("test_"):
            continue
        rel = str(f.relative_to(root))
        for m in PY_APP_IMPORT.finditer(read(f)):
            if m.group(1):
                mod = "app." + m.group(1)
                index[mod].add(rel)
                for name in re.split(r"[,\s()]+", m.group(2)):
                    if name:
                        index[f"{mod}.{name}"].add(rel)
            else:
                index["app." + m.group(3)].add(rel)
    return {k: sorted(v) for k, v in index.items()}


def code_map(root: Path, intro: dict, n: dict) -> dict:
    skip = set(n["skip_dirs"])
    tests = backend_test_index(root, skip)
    routes_by_file = defaultdict(list)
    for r in intro["routes"]:
        routes_by_file[r["file"]].append(r)
    tables_by_file = defaultdict(list)
    for t in intro["tables"]:
        tables_by_file[t["file"]].append(t["name"])
    folders, files = [], []
    for top in ["backend/app", "backend/alembic", "backend/tests", "backend/scripts", "scripts", "tools"]:
        base = root / top
        if not base.exists():
            continue
        seen_dirs = set()
        for f in walk_files(base, skip):
            rel = str(f.relative_to(root))
            d = str(f.parent.relative_to(root))
            if d not in seen_dirs:
                seen_dirs.add(d)
                folders.append(d)
            if f.suffix not in CODE_EXT and f.name not in ("notes.json",):
                continue
            if top == "backend/alembic" and "/versions/" in rel:
                continue
            if top == "backend/tests" and "/fixtures/" in rel:
                continue
            text = read(f)
            desc = n["files"].get(rel)
            extra = {}
            if not desc:
                if rel in routes_by_file:
                    rs = routes_by_file[rel]
                    tags = sorted({t for r in rs for t in r["tags"]})
                    desc = f"{len(rs)} routes ({', '.join(tags)})."
                elif rel in tables_by_file:
                    desc = "Tables: " + ", ".join(tables_by_file[rel]) + "."
                elif f.suffix == ".py":
                    defs = py_defines(text)
                    desc = (
                        ("Defines " + ", ".join(defs[:6]) + (" ..." if len(defs) > 6 else "") + ".") if defs else "Package or module setup."
                    )
                elif f.suffix in (".ts", ".tsx"):
                    ex = ts_exports(text)
                    desc = ("Exports " + ", ".join(ex[:6]) + ".") if ex else ""
                else:
                    desc = f"Script ({f.suffix or 'file'})."
            covered = []
            if f.suffix == ".py" and rel.startswith("backend/app/"):
                covered = tests.get(py_module(rel), [])
            extra["tests"] = covered
            files.append({"path": rel, "desc": desc, "lines": text.count("\n") + 1, **extra})
    for top in ["frontend/src", "mobile/src", "frontend/e2e", "frontend/messages"]:
        base = root / top
        if not base.exists():
            continue
        groups = defaultdict(list)
        for f in walk_files(base, skip):
            if f.suffix not in CODE_EXT and f.suffix != ".json" and f.suffix != ".css":
                continue
            rel = f.relative_to(root)
            parts = rel.parts
            depth = 4 if parts[2] in ("features", "components", "lib", "app", "shared") and len(parts) > 4 else 3
            key = "/".join(parts[: min(depth, len(parts) - 1)])
            groups[key].append(f)
        for key, fs in sorted(groups.items()):
            tests_here = [str(x.relative_to(root)) for x in fs if re.search(r"\.(test|spec)\.tsx?$", x.name)]
            index = next((x for x in fs if x.name in ("index.ts", "index.tsx") and str(x.parent.relative_to(root)) == key), None)
            exports = ts_exports(read(index)) if index else []
            desc = n["folders"].get(key)
            if not desc:
                desc = f"{len(fs)} files" + (f"; exports {', '.join(exports[:6])}" if exports else "") + "."
            folders.append(key)
            files.append({"path": key + "/", "desc": desc, "lines": None, "tests": tests_here, "group": True, "count": len(fs)})
    return {"folders": sorted(set(folders)), "files": files}


def migrations(root: Path) -> list[dict]:
    out = []
    vdir = root / "backend" / "alembic" / "versions"
    for f in sorted(vdir.glob("*.py")):
        text = read(f)
        rev = re.search(r"^revision\s*(?::\s*str)?\s*=\s*['\"]([^'\"]+)", text, re.MULTILINE)
        down = re.search(r"^down_revision[^=]*=\s*['\"]?([^'\"\n]+)", text, re.MULTILINE)
        touched = sorted(
            set(
                re.findall(
                    r"op\.(?:create_table|add_column|drop_column|alter_column|create_index|drop_table|bulk_insert)\(\s*['\"]([a-z_]+)['\"]",
                    text,
                )
            )
        )
        out.append(
            {
                "file": str(f.relative_to(root)),
                "revision": rev.group(1) if rev else f.stem.split("_")[0],
                "down": down.group(1).strip() if down else None,
                "title": f.stem.split("_", 1)[1].replace("_", " ") if "_" in f.stem else f.stem,
                "tables": touched,
                "has_downgrade": bool(re.search(r"def downgrade\(\)[^:]*:\s*\n(?!\s*pass\b)", text)),
            }
        )
    return out


def api_users(root: Path, skip: set[str]) -> dict[str, dict[str, set[str]]]:
    users = {"website": defaultdict(set), "mobile": defaultdict(set)}
    for side, base in (("website", root / "frontend" / "src"), ("mobile", root / "mobile" / "src")):
        for f in walk_files(base, skip):
            if f.suffix not in (".ts", ".tsx") or "schema.d.ts" in f.name or "__tests__" in f.parts or ".test." in f.name:
                continue
            rel = f.relative_to(root).parts
            owner = "/".join(rel[:4]) if len(rel) > 4 and rel[2] in ("features", "lib", "components") else "/".join(rel[:3])
            for p in API_PATH.findall(read(f)):
                users[side][p.split("?")[0]].add(owner)
    return users


def web_url(rel_dir: str) -> tuple[str, str]:
    parts = rel_dir.split("/")
    group = next((p for p in parts if p.startswith("(") and p.endswith(")")), "")
    url_parts = [p for p in parts if not (p.startswith("(") and p.endswith(")")) and p != "[locale]"]
    return "/" + "/".join(url_parts), group


def screens(root: Path, n: dict, users: dict) -> dict:
    web = []
    app_dir = root / "frontend" / "src" / "app"
    feature_paths = defaultdict(set)
    for table in users.values():
        for path, owners in table.items():
            for o in owners:
                feature_paths[o].add(path)
    for page in sorted(app_dir.rglob("page.tsx")):
        rel_dir = str(page.parent.relative_to(app_dir))
        url, group = web_url(rel_dir)
        text = read(page)
        feats = sorted(set(FEATURE_IMPORT.findall(text)))
        layout_feats = set()
        for parent in [page.parent, *page.parent.parents]:
            if parent == app_dir.parent:
                break
            lay = parent / "layout.tsx"
            if lay.exists():
                layout_feats |= set(FEATURE_IMPORT.findall(read(lay)))
        endpoints = set()
        guarded = False
        for feat in feats:
            folder = root / "frontend" / "src" / "features" / feat
            endpoints |= feature_paths.get(f"frontend/src/features/{feat}", set())
            if any("useRequireAuth" in read(x) for x in folder.rglob("*.tsx") if "__tests__" not in x.parts):
                guarded = True
        drawing = n["drawings"].get(url) or next(
            (v for k, v in sorted(n["drawings"].items(), key=lambda kv: -len(kv[0])) if k != "/" and url.startswith(k + "/")), None
        )
        web.append(
            {
                "url": url,
                "file": str(page.relative_to(root)),
                "group": group,
                "audience": n["audience"].get(group, "everyone"),
                "guarded": guarded,
                "features": feats,
                "layout_features": sorted(layout_feats - set(feats)),
                "endpoints": sorted(endpoints),
                "drawing": f"docs/design/{drawing}" if drawing else None,
            }
        )
    phone = []
    mapp = root / "mobile" / "src" / "app"
    for f in sorted(mapp.rglob("*.tsx")):
        if f.name.startswith("_") or f.name.startswith("+"):
            continue
        rel = f.relative_to(mapp)
        parts = [p for p in rel.with_suffix("").parts if not (p.startswith("(") and p.endswith(")"))]
        if parts and parts[-1] == "index":
            parts = parts[:-1]
        url = "/" + "/".join(parts)
        text = read(f)
        feats = sorted(set(FEATURE_IMPORT.findall(text)))
        endpoints = set()
        for feat in feats:
            endpoints |= feature_paths.get(f"mobile/src/features/{feat}", set())
        phone.append(
            {
                "url": url,
                "file": str(f.relative_to(root)),
                "tab": "(tabs)" in rel.parts,
                "features": feats,
                "endpoints": sorted(endpoints),
            }
        )
    return {"website": web, "phone": phone}


def services(root: Path, intro: dict, skip: set[str]) -> list[dict]:
    base = root / "backend" / "app" / "services"
    tables_by_class = {}
    for t in intro["tables"]:
        if t["class"]:
            tables_by_class[f"app.models.{t['module']}.{t['class']}"] = t["name"]
    routes_by_service = defaultdict(list)
    for r in intro["routes"]:
        for s in r["services"]:
            routes_by_service[s].append(f"{r['method']} {r['path']}")
    jobs_by_module = defaultdict(list)
    for j in intro["jobs"]["functions"] + intro["jobs"]["crons"]:
        jobs_by_module[j["module"]].append(j["name"])
    job_module = {j["name"]: j["module"] for j in intro["jobs"]["functions"] + intro["jobs"]["crons"]}
    events_by_job = defaultdict(list)
    for e in intro["jobs"]["outbox"]:
        events_by_job[e["job"]].append(e["event"])
    units = []
    for entry in sorted(base.iterdir()):
        if entry.name.startswith("_") or entry.name == "data":
            continue
        if entry.is_dir():
            files = [f for f in walk_files(entry, skip) if f.suffix == ".py"]
            name = entry.name
        elif entry.suffix == ".py":
            files = [entry]
            name = entry.stem
        else:
            continue
        tables, uses, functions, jobs, events = set(), set(), [], [], []
        for f in files:
            text = read(f)
            mod = py_module(str(f.relative_to(root)))
            functions += [d for d in py_defines(text)]
            jobs += jobs_by_module.get(mod, [])
            for m in PY_APP_IMPORT.finditer(text):
                if m.group(1) and m.group(1).startswith("models."):
                    for nm in re.split(r"[,\s()]+", m.group(2)):
                        full = f"app.{m.group(1)}.{nm}"
                        if full in tables_by_class:
                            tables.add(tables_by_class[full])
                if m.group(1) and m.group(1).startswith("services."):
                    other = m.group(1).removeprefix("services.").split(".")[0]
                    if other != name:
                        uses.add(other)
                    elif m.group(1) == "services":
                        pass
                if m.group(1) == "services":
                    for nm in re.split(r"[,\s()]+", m.group(2)):
                        if nm and nm != name:
                            uses.add(nm)
        for job in jobs:
            events += events_by_job.get(job, [])
        worker_jobs = [j for j, mod in job_module.items() if mod.startswith(f"app.services.{name}.") or mod == f"app.services.{name}"]
        route_list = sorted({r for k, v in routes_by_service.items() if k == name or k.startswith(name + ".") for r in v})
        units.append(
            {
                "name": name,
                "path": str(entry.relative_to(root)) + ("/" if entry.is_dir() else ""),
                "files": len(files),
                "functions": functions,
                "tables": sorted(tables),
                "uses": sorted(uses),
                "routes": route_list,
                "jobs": sorted(set(jobs) | set(worker_jobs)),
                "events": sorted(set(events)),
            }
        )
    return units


def flatten(d: dict, prefix: str = ""):
    for k, v in d.items():
        key = f"{prefix}.{k}" if prefix else k
        if isinstance(v, dict):
            yield from flatten(v, key)
        else:
            yield key, v


def glossary(root: Path, n: dict, intro: dict) -> dict:
    langs = {}
    for lang in ("fr", "en", "ar"):
        p = root / "frontend" / "messages" / f"{lang}.json"
        langs[lang] = dict(flatten(json.loads(read(p)))) if p.exists() else {}
    terms = []
    for g in n["glossary"]:
        key = g.get("key")
        row = {"term": g["term"], "means": g["means"], "key": key}
        if key:
            for lang in ("fr", "en", "ar"):
                row[lang] = langs[lang].get(key)
        terms.append(row)
    values = []
    for t in intro["tables"]:
        for c in t["columns"]:
            if c["allowed"] and c["name"] in ("status", "state", "kind", "direction", "role", "stage", "outcome", "tier", "level"):
                values.append({"table": t["name"], "column": c["name"], "values": c["allowed"]})
    lookups = [t["name"] for t in intro["tables"] if t["lookup"]]
    return {"terms": terms, "values": values, "lookups": lookups, "personas": intro["personas"]}


HEADING = re.compile(r"^## (.+?)\s*$")
DATE = re.compile(r"(\d{4}-\d{2}-\d{2})")


def decisions(root: Path) -> list[dict]:
    p = root / "docs" / "decisions.md"
    lines = read(p).splitlines()
    out = []
    for i, line in enumerate(lines):
        m = HEADING.match(line)
        if not m:
            continue
        title = m.group(1)
        date = DATE.search(title)
        body = ""
        for nxt in lines[i + 1 : i + 40]:
            if nxt.startswith("## "):
                break
            s = nxt.strip().lstrip("-*> ").strip()
            if s and not s.startswith("#"):
                body = s
                break
        out.append({"title": title, "date": date.group(1) if date else None, "line": i + 1, "first": first_sentence(body)})
    out.reverse()
    return out


def first_sentence(text: str, limit: int = 180) -> str:
    text = re.sub(r"\s+", " ", text).strip()
    m = re.match(r"(.+?[.!?])(\s|$)", text)
    s = m.group(1) if m else text
    return s if len(s) <= limit else s[: limit - 1].rstrip() + "…"


DOC_TEXT = {".md", ".html", ".tex", ".txt", ".json", ".puml", ".py", ".sh", ".css", ".js", ".bib", ".csv", ".yml", ".yaml"}


def docs_index(root: Path, n: dict) -> dict:
    base = root / "docs"
    dates = {}
    current = None
    for line in git(root, "log", "--format=@%cs", "--name-only", "--", "docs").splitlines():
        if line.startswith("@"):
            current = line[1:]
        elif line.strip() and current and line not in dates:
            dates[line] = current
    history_words = ("history", "todo", "build-notes", "handoff", "review-log", "versions", "benchmark", "backend-todo", "improvements")
    entries, assets = [], defaultdict(int)
    for f in walk_files(base, set(n["skip_dirs"]) - {"fonts", "photos", "videos", "models"}):
        rel = str(f.relative_to(root))
        if rel.startswith("docs/atlas/"):
            continue
        if f.suffix.lower() not in DOC_TEXT or f.suffix == ".json" and f.name != "openapi.json":
            assets[str(f.parent.relative_to(root))] += 1
            continue
        if (
            f.suffix in (".css", ".js", ".py", ".sh", ".csv", ".bib", ".yml", ".yaml", ".puml", ".txt")
            and "/" in rel[5:]
            and not rel.startswith(("docs/design/generators", "docs/report/tools"))
        ):
            assets[str(f.parent.relative_to(root))] += 1
            continue
        text = read(f)
        title = ""
        if f.suffix == ".md":
            title = next((ln.lstrip("# ").strip() for ln in text.splitlines() if ln.startswith("#")), "")
        elif f.suffix == ".html":
            m = re.search(r"<title>(.*?)</title>", text, re.DOTALL | re.IGNORECASE)
            title = re.sub(r"\s+", " ", m.group(1)).strip() if m else ""
        elif f.suffix == ".tex":
            m = re.search(r"\\(?:chapter|section)\*?\{([^}]*)\}", text)
            title = m.group(1) if m else ""
        state = "history" if any(w in rel for w in history_words) else "current"
        labels = (
            [f"area:{rel.split('/')[1] if rel.count('/') > 1 else 'docs'}"]
            + labels_for(rel + " " + title, n["topics"])
            + [f"state:{state}"]
        )
        entries.append({"path": rel, "title": title or f.name, "changed": dates.get(rel), "labels": labels})
    return {"docs": entries, "assets": dict(sorted(assets.items()))}


def rules(root: Path, n: dict) -> list[dict]:
    text = read(root / "CLAUDE.md")
    out = []
    section = None
    rule_words = {
        "privacy": ["phone", "private", "evidence", "original", "masked", "personal", "watermark", "logged", "never shown", "e-mail"],
        "wording": ["label", "scammer", "fraud", "facts", "won/lost", "accus"],
        "evidence": ["evidence", "photo", "screenshot"],
        "ai": ["ai ", "ai.", "ai may", "ai output", "provider"],
        "stores": ["store"],
        "security": ["hmac", "encrypt", "argon2", "secret", ".env", "key"],
        "change": ["migration", "lookup", "settings", "version", "soft delete", "append-only", "rotation"],
        "code": ["comment", "services/", "tests", "api-first", "outbox"],
        "market": ["marché", "money", "delivery", "conversation"],
        "community": ["communit", "reaction"],
    }
    for i, line in enumerate(text.splitlines()):
        if line.startswith("## "):
            title = line[3:].strip()
            section = (
                "hard"
                if title.startswith("Hard rules")
                else "change"
                if title.startswith("Design for change")
                else "frontend"
                if title.startswith("Frontend rules")
                else None
            )
            continue
        if section and line.startswith("- "):
            body = line[2:].strip()
            low = body.lower()
            labels = [f"rule:{k}" for k, ws in rule_words.items() if any(w in low for w in ws)]
            out.append({"id": "", "section": section, "text": body, "line": i + 1, "labels": labels})
        elif section and out and line.startswith("  ") and out[-1]["section"] == section:
            out[-1]["text"] += " " + line.strip()
    prefix = {"hard": "H", "change": "C", "frontend": "F"}
    counts = defaultdict(int)
    for r in out:
        counts[r["section"]] += 1
        r["id"] = f"{prefix[r['section']]}{counts[r['section']]:02d}"
    return out


def status(root: Path) -> dict:
    log = [ln.split("\x1f") for ln in git(root, "log", "-15", "--format=%h\x1f%cs\x1f%s").splitlines()]
    dirty = [ln for ln in git(root, "status", "--porcelain").splitlines() if ln.strip()]
    branch = git(root, "rev-parse", "--abbrev-ref", "HEAD").strip()
    oq = read(root / "docs" / "open-questions.md").splitlines()
    open_sections = []
    cur = None
    for i, line in enumerate(oq):
        if line.startswith("## "):
            cur = {"title": line[3:].strip(), "line": i + 1, "open": 0, "answered": 0}
            open_sections.append(cur)
        elif cur and re.match(r"^\s*[-*\d]", line):
            low = line.lower()
            if any(w in low for w in ("answered", "decided", "done", "✅", "~~")):
                cur["answered"] += 1
            else:
                cur["open"] += 1
    plan = read(root / "docs" / "build-plan.md").splitlines()
    plan_heads = [{"title": ln.lstrip("# ").strip(), "line": i + 1} for i, ln in enumerate(plan) if ln.startswith(("## ", "### "))]
    return {
        "branch": branch,
        "commits": [{"hash": a, "date": b, "subject": c} for a, b, c in log if c],
        "uncommitted": len(dirty),
        "open_questions": open_sections,
        "build_plan": plan_heads,
    }


def collect(root: Path) -> dict:
    n = notes()
    intro = introspect(root)
    skip = set(n["skip_dirs"])
    users = api_users(root, skip)
    data = {
        "top": sorted(p.name for p in root.iterdir() if p.is_dir() and not p.name.startswith(".")),
        "notes": n,
        "intro": intro,
        "code": code_map(root, intro, n),
        "migrations": migrations(root),
        "users": {side: {k: sorted(v) for k, v in t.items()} for side, t in users.items()},
        "screens": screens(root, n, users),
        "services": services(root, intro, skip),
        "glossary": glossary(root, n, intro),
        "decisions": decisions(root),
        "docs": docs_index(root, n),
        "rules": rules(root, n),
        "status": status(root),
    }
    return data
