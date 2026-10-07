"""Every result code an AI check writes (services/ai/checks.py: `detail_code=...`) is declared in
DETAIL_CODES under that check, and every declared code is written somewhere: the screens word
the declared list in fr / ar / en, so a new result needs its words too. Read from the source (no
import, no database)."""

import ast
from pathlib import Path

SOURCE = Path(__file__).resolve().parents[1] / "app" / "services" / "ai" / "checks.py"


def _tree() -> ast.Module:
    return ast.parse(SOURCE.read_text(encoding="utf-8"))


def _declared(tree: ast.Module, name: str):
    for node in tree.body:
        target = node.target if isinstance(node, ast.AnnAssign) else None
        if isinstance(node, ast.Assign) and len(node.targets) == 1:
            target = node.targets[0]
        if isinstance(target, ast.Name) and target.id == name:
            return ast.literal_eval(node.value)
    raise AssertionError(f"{name} not found in checks.py")


def _used(tree: ast.Module) -> dict[str, set[str]]:
    """check code -> the detail codes its function writes (keyword detail_code="...", or the
    third argument of the local `result(...)` helper)."""
    out: dict[str, set[str]] = {}
    for fn in tree.body:
        if not isinstance(fn, ast.AsyncFunctionDef | ast.FunctionDef):
            continue
        check = None
        codes: set[str] = set()
        for node in ast.walk(fn):
            if (
                isinstance(node, ast.Assign)
                and [getattr(t, "id", None) for t in node.targets] == ["code"]
                and isinstance(node.value, ast.Constant)
            ):
                check = node.value.value
            if isinstance(node, ast.Call):
                for kw in node.keywords:
                    if kw.arg == "detail_code" and isinstance(kw.value, ast.Constant):
                        codes.add(kw.value.value)
                if (
                    isinstance(node.func, ast.Name)
                    and node.func.id == "result"
                    and len(node.args) >= 3
                    and isinstance(node.args[2], ast.Constant)
                ):
                    codes.add(node.args[2].value)
        if check and codes:
            out.setdefault(check, set()).update(codes)
    return out


def test_every_written_result_code_is_declared_and_every_declared_one_is_written():
    tree = _tree()
    declared = _declared(tree, "DETAIL_CODES")
    checks = _declared(tree, "CODES")
    assert set(declared) == set(checks)  # every check has its result codes
    used = _used(tree)
    assert set(used) == set(checks)
    for check, codes in used.items():
        assert codes == set(declared[check]), check


def test_the_reporter_problems_and_file_signs_are_codes():
    tree = _tree()
    assert _declared(tree, "REPORTER_PROBLEMS") == (
        "young_account",
        "low_credibility",
        "strikes",
        "dismissed",
        "sanctions",
    )
    assert set(_declared(tree, "REUSE_CODES")) == {"same_file", "same_picture"}
    assert set(_declared(tree, "SIGN_CODES")) == {"editor_software", "two_versions"}
