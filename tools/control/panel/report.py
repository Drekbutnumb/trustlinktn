import platform
import re
from datetime import datetime

from panel import journal, system
from panel.config import PIECES, ROOT, VAR
from panel.procs import log_path

SECRET_NAME = re.compile(r"(PASSWORD|SECRET|KEY|TOKEN)", re.IGNORECASE)
ERROR_LINE = re.compile(r"(error|exception|traceback|failed|fatal|refused|killed)", re.IGNORECASE)
PHONE = re.compile(r"(?<![\d.:/-])(?:\+?216\s?)?[2-9]\d[ .]?\d{3}[ .]?\d{3}(?![\d.:/-])")


def env_secrets() -> list[str]:
    return sorted(
        (v for k, v in system.read_env().items() if SECRET_NAME.search(k) and len(v) >= 4),
        key=len,
        reverse=True,
    )


def scrub(text: str, secrets: list[str] | None = None) -> str:
    for value in secrets if secrets is not None else env_secrets():
        text = text.replace(value, "***")
    text = re.sub(r"(key|token|api_key|password)=[^&\s\"']+", r"\1=***", text, flags=re.IGNORECASE)
    text = re.sub(r"Bearer [A-Za-z0-9._-]+", "Bearer ***", text)
    return PHONE.sub("<phone>", text)


def versions() -> dict[str, str]:
    out = {"python (panel)": platform.python_version(), "system": platform.platform()}
    for name, cmd in (
        ("uv", ["uv", "--version"]),
        ("node", ["node", "--version"]),
        ("pnpm", ["pnpm", "--version"]),
        ("docker", ["docker", "--version"]),
        ("chrome", ["google-chrome", "--version"]),
        ("adb", ["adb", "version"]),
        ("scrcpy", ["scrcpy", "--version"]),
    ):
        r = system.run(cmd, timeout=10)
        out[name] = (r.out or r.err).strip().splitlines()[0] if (r.out or r.err).strip() else f"not found ({r.code})"
    return out


def write(snapshot: dict, diagnosis: dict | None = None) -> dict:
    secrets = env_secrets()
    now = datetime.now().astimezone()
    lines = [f"TrustLinkTN health report — {now.isoformat(timespec='seconds')}", f"Project: {ROOT}", ""]
    lines.append("## Versions")
    lines += [f"- {k}: {v}" for k, v in versions().items()]
    lines += [
        "",
        "## Git",
        f"- branch: {system.git_branch()}",
        f"- HEAD: {system.run(['git', 'log', '-1', '--format=%h %cs %s'], timeout=10).out.strip()}",
    ]
    lines.append(f"- uncommitted files: {system.git_dirty()}")
    lines += ["", "## Pieces"]
    for p in snapshot.get("pieces", []):
        lines.append(
            f"- {p['key']}: {p.get('state')} {('(' + str(p.get('reason')) + ')') if p.get('reason') else ''} port={p.get('port')} ram={p.get('ram')}"
        )
    lines += ["", "## Warnings"]
    lines += [f"- [{w['level']}] {w['text']['en']}" for w in snapshot.get("warnings", [])] or ["- none"]
    if diagnosis:
        lines += ["", "## Diagnosis"]
        lines += [f"- [{c['status']}] {c['label']['en']}: {c.get('cause', {}).get('en', '')}" for c in diagnosis.get("checks", [])]
    env = system.read_env()
    lines += ["", "## .env keys (names only)"]
    lines += [f"- {k}: {'set' if v else 'empty'}" for k, v in sorted(env.items())] or ["- no .env file"]
    lines += ["", "## Last error lines per piece"]
    for p in PIECES:
        path = log_path(p.key)
        if not path.exists():
            continue
        errs = [ln for ln in path.read_text(encoding="utf-8", errors="replace").splitlines()[-3000:] if ERROR_LINE.search(ln)]
        if errs:
            lines.append(f"### {p.key}")
            lines += [f"    {ln[:300]}" for ln in errs[-15:]]
    lines += ["", "## Panel journal (last 40)"]
    lines += [f"- {e['at']} {e['action']}: {e['result']}" for e in journal.tail(40)]
    text = scrub("\n".join(lines) + "\n", secrets)
    out_dir = VAR / "reports"
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / f"health-{now.strftime('%Y%m%d-%H%M%S')}.txt"
    path.write_text(text, encoding="utf-8")
    journal.write("health report", str(path.relative_to(VAR.parent)))
    return {"ok": True, "path": str(path), "text": text}
