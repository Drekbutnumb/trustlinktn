import argparse
import ast
import io
import json
import re
import subprocess
import sys
import tokenize
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

PY_KEEP = re.compile(r"#\s*(type:|noqa|pragma|fmt:|pylint:|mypy:|ruff:|isort:|pyright:|nosec)")
TS_EXT = {".ts", ".tsx", ".js", ".mjs", ".cjs", ".jsx"}
HASH_FULL_LINE = {".ps1", ".sh", ".yml", ".yaml", ".toml"}
EXCLUDE_EXACT = {
    "frontend/src/lib/api/schema.d.ts",
    "mobile/src/lib/api/schema.d.ts",
    "mobile/src/shared/tokens.ts",
    "frontend/next-env.d.ts",
    "mobile/expo-env.d.ts",
}
EXCLUDE_PREFIX = ("docs/design/", "docs/defence/", "node_modules/")
SYNC_MARK = "SYNCED FROM frontend/"


def tracked_files():
    out = subprocess.run(["git", "ls-files"], cwd=ROOT, capture_output=True, text=True, check=True)
    return [line.strip() for line in out.stdout.splitlines() if line.strip()]


def wanted(rel):
    if rel in EXCLUDE_EXACT or rel.startswith(EXCLUDE_PREFIX) or "/node_modules/" in rel:
        return False
    if rel.startswith("docs/design/generators/") and rel.endswith(".py"):
        return True
    ext = Path(rel).suffix.lower()
    return ext in {".py", ".css", ".cmd", ".tex", ".puml", ".iuml"} | TS_EXT | HASH_FULL_LINE


def read(path):
    raw = path.read_bytes()
    text = raw.decode("utf-8")
    return text


def write(path, text):
    path.write_bytes(text.encode("utf-8"))


def lines_of(text):
    return text.splitlines(keepends=True)


def eol(line):
    if line.endswith("\r\n"):
        return "\r\n"
    if line.endswith("\n"):
        return "\n"
    return ""


ROUTE_VERBS = {"get", "post", "put", "patch", "delete", "head", "options", "api_route"}


def is_api_doc(node):
    if isinstance(node, ast.ClassDef):
        return True
    if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
        return any(
            isinstance(d, ast.Call) and isinstance(d.func, ast.Attribute) and d.func.attr in ROUTE_VERBS
            for d in node.decorator_list
        )
    return False


def docstring_nodes(tree, api=False):
    found = []
    for node in ast.walk(tree):
        if isinstance(node, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)):
            if api and is_api_doc(node):
                continue
            body = node.body
            if (
                body
                and isinstance(body[0], ast.Expr)
                and isinstance(body[0].value, ast.Constant)
                and isinstance(body[0].value.value, str)
            ):
                found.append((node, body[0]))
    return found


def normalized_ast(tree, api=False):
    for node, doc in docstring_nodes(tree, api):
        rest = node.body[1:]
        node.body = rest if isinstance(node, ast.Module) or rest else [ast.Pass()]
    return ast.dump(tree, include_attributes=False)


def strip_python(text, api=False):
    lines = lines_of(text)
    drop = set()
    cut = {}
    tokens = list(tokenize.generate_tokens(io.StringIO(text).readline))
    for tok in tokens:
        if tok.type != tokenize.COMMENT:
            continue
        row, col = tok.start
        idx = row - 1
        comment = tok.string
        if idx == 0 and comment.startswith("#!"):
            continue
        if idx <= 1 and re.match(r"#.*coding[:=]", comment):
            continue
        if PY_KEEP.search(comment):
            continue
        before = lines[idx][:col]
        if before.strip() == "":
            drop.add(idx)
        else:
            cut[idx] = len(before.rstrip())
    tree = ast.parse(text)
    replace_with_pass = {}
    for node, doc in docstring_nodes(tree, api):
        first, last = doc.lineno - 1, doc.end_lineno - 1
        head = lines[first][: doc.col_offset]
        tail = lines[last][doc.end_col_offset :]
        if head.strip() or tail.strip().split("#")[0].strip():
            continue
        for i in range(first, last + 1):
            drop.add(i)
            cut.pop(i, None)
        if len(node.body) == 1 and not isinstance(node, ast.Module):
            replace_with_pass[first] = head
    out = []
    for i, line in enumerate(lines):
        if i in replace_with_pass:
            out.append(replace_with_pass[i] + "pass" + (eol(line) or "\n"))
            continue
        if i in drop:
            continue
        if i in cut:
            out.append(line[: cut[i]] + eol(line))
            continue
        out.append(line)
    result = "".join(out)
    if text.strip() and not result.strip():
        result = ""
    return result


def check_python(before, after, api=False):
    try:
        a = normalized_ast(ast.parse(before), api)
        b = ast.dump(ast.parse(after), include_attributes=False)
    except SyntaxError as exc:
        return f"syntax error after stripping: {exc}"
    return None if a == b else "the program changed (AST differs)"


def strip_css(text):
    out = []
    i, n = 0, len(text)
    quote = None
    while i < n:
        c = text[i]
        if quote:
            out.append(c)
            if c == "\\" and i + 1 < n:
                out.append(text[i + 1])
                i += 2
                continue
            if c == quote:
                quote = None
            i += 1
            continue
        if c in "\"'":
            quote = c
            out.append(c)
            i += 1
            continue
        if text.startswith("/*", i):
            end = text.find("*/", i + 2)
            end = n if end == -1 else end + 2
            out.append("\0")
            i = end
            continue
        out.append(c)
        i += 1
    joined = "".join(out)
    result = []
    for line in lines_of(joined):
        if "\0" in line:
            stripped = line.replace("\0", "")
            if stripped.strip() == "":
                continue
            content = stripped.rstrip("\r\n").rstrip()
            result.append(content + eol(line))
        else:
            result.append(line)
    return "".join(result)


def strip_hash_full_line(text, ext):
    out = []
    lines = lines_of(text)
    in_block = False
    for i, line in enumerate(lines):
        s = line.strip()
        if ext == ".ps1":
            if in_block:
                if "#>" in s:
                    in_block = False
                continue
            if s.startswith("<#"):
                if "#>" not in s[2:]:
                    in_block = True
                continue
            if s.lower().startswith("#requires"):
                out.append(line)
                continue
        if i == 0 and s.startswith("#!"):
            out.append(line)
            continue
        if s.startswith("#"):
            continue
        out.append(line)
    return "".join(out)


def strip_cmd(text):
    out = []
    for line in lines_of(text):
        s = line.strip()
        if s.lower().startswith("rem ") or s.lower() == "rem" or s.startswith("::"):
            continue
        out.append(line)
    return "".join(out)


TEX_SKIP = re.compile(r"\\(url|href|verb|path|nolinkurl)\b")


def strip_tex(text):
    out = []
    for line in lines_of(text):
        body, end = line.rstrip("\r\n"), eol(line)
        if TEX_SKIP.search(body):
            out.append(line)
            continue
        pos = find_tex_comment(body)
        if pos is None:
            out.append(line)
            continue
        before = body[:pos]
        if before.strip() == "":
            continue
        if before.endswith((" ", "\t")):
            out.append(before.rstrip() + end)
        else:
            out.append(before + "%" + end)
    return "".join(out)


def find_tex_comment(body):
    i = 0
    while i < len(body):
        c = body[i]
        if c == "\\":
            i += 2
            continue
        if c == "%":
            return i
        i += 1
    return None


def strip_puml(text):
    out = []
    in_block = False
    for line in lines_of(text):
        s = line.strip()
        if in_block:
            if s.endswith("'/"):
                in_block = False
            continue
        if s.startswith("/'"):
            if not s.endswith("'/") or s == "/'":
                in_block = True
            continue
        if s.startswith("'"):
            continue
        out.append(line)
    return "".join(out)


def collapse_blank_lines(text, keep=2):
    pattern = r"(\r?\n)(?:[ \t]*\r?\n){%d,}" % (keep + 1)
    return re.sub(pattern, lambda m: m.group(1) * (keep + 1), text)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("paths", nargs="*")
    parser.add_argument("--dry-run", action="store_true")
    parser.add_argument("--report")
    args = parser.parse_args()
    files = args.paths or [f for f in tracked_files() if wanted(f)]
    stats = {"changed": 0, "unchanged": 0, "errors": [], "by_ext": {}}
    ts_files = []
    for rel in files:
        path = ROOT / rel
        if not path.is_file():
            continue
        ext = path.suffix.lower()
        if ext in TS_EXT:
            ts_files.append(rel)
            continue
        text = read(path)
        if SYNC_MARK in text[:300]:
            continue
        try:
            if ext == ".py":
                api = rel.replace("\\", "/").startswith("backend/app/api/")
                new = strip_python(text, api)
                problem = check_python(text, new, api)
                if problem:
                    stats["errors"].append(f"{rel}: {problem}")
                    continue
            elif ext == ".css":
                new = collapse_blank_lines(strip_css(text), 1)
            elif ext in HASH_FULL_LINE:
                new = strip_hash_full_line(text, ext)
            elif ext == ".cmd":
                new = strip_cmd(text)
            elif ext == ".tex":
                new = strip_tex(text)
            elif ext in {".puml", ".iuml"}:
                new = strip_puml(text)
            else:
                continue
        except Exception as exc:
            stats["errors"].append(f"{rel}: {type(exc).__name__}: {exc}")
            continue
        if new != text:
            stats["changed"] += 1
            stats["by_ext"][ext] = stats["by_ext"].get(ext, 0) + 1
            if not args.dry_run:
                write(path, new)
        else:
            stats["unchanged"] += 1
    if ts_files:
        node = subprocess.run(
            ["node", str(Path(__file__).with_name("strip-ts.mjs"))]
            + (["--dry-run"] if args.dry_run else []),
            cwd=ROOT,
            input="\n".join(ts_files),
            capture_output=True,
            text=True,
            encoding="utf-8",
        )
        if node.returncode != 0:
            stats["errors"].append("strip-ts.mjs failed: " + node.stderr[-2000:])
        else:
            ts = json.loads(node.stdout)
            stats["changed"] += ts["changed"]
            stats["unchanged"] += ts["unchanged"]
            stats["errors"] += ts["errors"]
            for k, v in ts["by_ext"].items():
                stats["by_ext"][k] = stats["by_ext"].get(k, 0) + v
    print(json.dumps({k: v for k, v in stats.items() if k != "errors"}, indent=1))
    for e in stats["errors"]:
        print("ERROR", e)
    if args.report:
        Path(args.report).write_text(json.dumps(stats, indent=1), encoding="utf-8")
    return 1 if stats["errors"] else 0


if __name__ == "__main__":
    sys.exit(main())
