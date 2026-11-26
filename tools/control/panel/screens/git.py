import re

from panel import changes, journal, safety, system

PREFIX = "git"
TAB = {"label": {"fr": "Git", "en": "Git"}, "order": 60}

NAME_OK = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._/-]{0,79}$")
SEP = "\x1f"


def _git(args: list[str], timeout: float = 20) -> system.Result:
    return system.run(["git", *args], timeout=timeout)


def _dirty_paths() -> list[str]:
    out = []
    for ln in _git(["status", "--porcelain", "--untracked-files=all"]).out.splitlines():
        if not ln.strip():
            continue
        path = ln[3:]
        if " -> " in path:
            path = path.split(" -> ", 1)[1]
        out.append(path.strip().strip('"'))
    return out


def _relevant(paths: list[str]) -> list[str]:
    return [p for p in paths if changes.safe_to_stash(p)]


def _branch_names() -> list[str]:
    r = _git(["for-each-ref", "refs/heads", "--format=%(refname:short)"])
    return [ln.strip() for ln in r.out.splitlines() if ln.strip()]


def _commit_rows(r: system.Result) -> list[dict]:
    rows = []
    for ln in r.out.splitlines():
        parts = ln.split(SEP)
        if len(parts) >= 4:
            rows.append({"hash": parts[0], "date": parts[1], "subject": parts[2], "author": parts[3]})
    return rows


def _overview() -> dict:
    branch = _git(["rev-parse", "--abbrev-ref", "HEAD"]).out.strip()
    dirty = _dirty_paths()
    head_rows = _commit_rows(_git(["log", "-1", f"--format=%h{SEP}%cs{SEP}%s{SEP}%an"]))
    commits = _commit_rows(_git(["log", "-15", f"--format=%h{SEP}%cs{SEP}%s{SEP}%an"]))
    branches = []
    fmt = SEP.join(["%(refname:short)", "%(committerdate:short)", "%(subject)"])
    for ln in _git(["for-each-ref", "--sort=-committerdate", "refs/heads", f"--format={fmt}"]).out.splitlines():
        parts = ln.split(SEP)
        if len(parts) >= 3:
            branches.append({"name": parts[0], "current": parts[0] == branch, "date": parts[1], "subject": parts[2]})
    up = _git(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"])
    upstream = up.out.strip() if up.ok and up.out.strip() else None
    ahead = behind = None
    if upstream:
        counts = _git(["rev-list", "--left-right", "--count", "@{u}...HEAD"])
        parts = counts.out.split()
        if counts.ok and len(parts) == 2:
            behind, ahead = int(parts[0]), int(parts[1])
    return {
        "branch": branch,
        "head": head_rows[0] if head_rows else None,
        "dirty": dirty[:200],
        "dirty_count": len(dirty),
        "commits": commits,
        "branches": branches,
        "upstream": upstream,
        "ahead": ahead,
        "behind": behind,
        "commands": [f"git push -u origin {branch}", "git pull", "git stash list", "git stash pop"],
    }


def _stash(body: dict) -> dict:
    res = safety.refuse_if_frozen("git stash")
    if res:
        return res
    files = [f for f in (body.get("files") or []) if isinstance(f, str)]
    if not files:
        files = _dirty_paths()
    return changes.stash(files)


def _switch(body: dict) -> dict:
    res = safety.refuse_if_frozen("git switch")
    if res:
        return res
    name = str(body.get("branch") or "")
    if name not in _branch_names():
        journal.write("git switch", "no_branch", name[:80], ok=False)
        return {"ok": False, "error": "no_branch"}
    count = len(_relevant(_dirty_paths()))
    if count:
        journal.write("git switch", "dirty", f"{name}: {count} file(s)", ok=False)
        return {"ok": False, "error": "dirty", "count": count}
    r = _git(["switch", name], timeout=60)
    journal.write("git switch", "ok" if r.ok else f"exit {r.code}", f"{name} {(r.out + r.err)[-300:]}", ok=r.ok)
    return {"ok": r.ok, "branch": name, "detail": (r.out + r.err)[-400:]}


def _create(body: dict) -> dict:
    res = safety.refuse_if_frozen("git create branch")
    if res:
        return res
    name = str(body.get("name") or "")
    if not NAME_OK.match(name) or ".." in name or name.endswith(("/", ".lock")):
        journal.write("git create", "bad_name", name[:80], ok=False)
        return {"ok": False, "error": "bad_name"}
    if name in _branch_names():
        journal.write("git create", "exists", name, ok=False)
        return {"ok": False, "error": "exists"}
    r = _git(["switch", "-c", name], timeout=60)
    journal.write("git create", "ok" if r.ok else f"exit {r.code}", f"{name} {(r.out + r.err)[-300:]}", ok=r.ok)
    return {"ok": r.ok, "branch": name, "detail": (r.out + r.err)[-400:]}


def get(monitor, path: str, q: dict):
    if path == "/api/git":
        return _overview()
    return None


def post(monitor, path: str, body: dict):
    if path == "/api/git/stash":
        return _stash(body)
    if path == "/api/git/switch":
        return _switch(body)
    if path == "/api/git/create":
        return _create(body)
    return None
