"""Which notification kinds the code sends, read from the source (F2, NTF-2).

Every `notify_user(...)` call (and every `Notification(kind=...)` written straight to the bell) is
found with the `ast` module and its kind is resolved:

- a string, or a conditional between strings;
- a name: a constant of the module (or one imported from another module of the app), or a local
  variable assigned strings in the same function;
- a parameter of a helper that passes it on (`notify_parties`, `_tell_buyer`...): the strings its
  callers give for that parameter.

A kind that cannot be read this way is reported (`unreadable`) so the test fails loudly and the
reader is extended, rather than letting a kind slip through.
"""

import ast
from dataclasses import dataclass, field
from pathlib import Path

APP = Path(__file__).resolve().parent.parent / "app"
SKIP = ("demo",)  # the demo seed writes bell rows of its own, nothing the app sends
MAX_DEPTH = 4


@dataclass
class Scan:
    kinds: dict[str, set[str]] = field(default_factory=dict)  # kind -> where it is sent
    unreadable: list[str] = field(default_factory=list)


@dataclass
class Module:
    name: str
    path: Path
    tree: ast.Module
    constants: dict[str, str] = field(default_factory=dict)
    imports: dict[str, tuple[str, str]] = field(default_factory=dict)  # alias -> (module, name)


def _modules() -> dict[str, Module]:
    out: dict[str, Module] = {}
    for path in sorted(APP.rglob("*.py")):
        rel = path.relative_to(APP.parent).with_suffix("")
        if rel.parts[1:2] and rel.parts[1] in SKIP:
            continue
        name = ".".join(rel.parts[:-1] if rel.parts[-1] == "__init__" else rel.parts)
        tree = ast.parse(path.read_text(encoding="utf-8"))
        mod = Module(name, path, tree)
        for node in tree.body:
            if isinstance(node, ast.Assign | ast.AnnAssign):
                value = node.value
                targets = node.targets if isinstance(node, ast.Assign) else [node.target]
                if isinstance(value, ast.Constant) and isinstance(value.value, str):
                    for t in targets:
                        if isinstance(t, ast.Name):
                            mod.constants[t.id] = value.value
            elif isinstance(node, ast.ImportFrom) and node.module:
                for alias in node.names:
                    mod.imports[alias.asname or alias.name] = (node.module, alias.name)
        out[name] = mod
    return out


def _call_name(call: ast.Call) -> str | None:
    f = call.func
    return f.id if isinstance(f, ast.Name) else f.attr if isinstance(f, ast.Attribute) else None


def _functions(tree: ast.Module):
    for node in ast.walk(tree):
        if isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef):
            yield node


def _owner(tree: ast.Module, call: ast.Call):
    """The innermost function that holds the call."""
    best = None
    for fn in _functions(tree):
        if any(n is call for n in ast.walk(fn)):
            best = fn
    return best


class Reader:
    def __init__(self) -> None:
        self.modules = _modules()
        self.calls: dict[str, list[tuple[Module, ast.Call]]] = {}
        for mod in self.modules.values():
            for node in ast.walk(mod.tree):
                if isinstance(node, ast.Call) and (name := _call_name(node)):
                    self.calls.setdefault(name, []).append((mod, node))

    def constant(self, mod: Module, name: str) -> str | None:
        if name in mod.constants:
            return mod.constants[name]
        if name in mod.imports:
            source, original = mod.imports[name]
            other = self.modules.get(source)
            return other.constants.get(original) if other else None
        return None

    def resolve(self, mod: Module, fn, expr: ast.expr, depth: int = 0) -> set[str] | None:
        """The kinds `expr` can be, or None when it cannot be read."""
        if depth > MAX_DEPTH:
            return None
        if isinstance(expr, ast.Constant) and isinstance(expr.value, str):
            return {expr.value}
        if isinstance(expr, ast.IfExp):
            a = self.resolve(mod, fn, expr.body, depth)
            b = self.resolve(mod, fn, expr.orelse, depth)
            return None if a is None or b is None else a | b
        if not isinstance(expr, ast.Name):
            return None
        if (value := self.constant(mod, expr.id)) is not None and not self._local(fn, expr.id):
            return {value}
        if fn is None:
            return None
        params = [a.arg for a in fn.args.posonlyargs + fn.args.args + fn.args.kwonlyargs]
        if expr.id in params:
            return self._from_callers(fn, expr.id, depth)
        return self._from_assignments(mod, fn, expr.id, depth)

    @staticmethod
    def _local(fn, name: str) -> bool:
        return fn is not None and any(
            isinstance(n, ast.Name) and n.id == name and isinstance(n.ctx, ast.Store)
            for n in ast.walk(fn)
        )

    def _from_assignments(self, mod: Module, fn, name: str, depth: int) -> set[str] | None:
        found: set[str] = set()
        for node in ast.walk(fn):
            if isinstance(node, ast.Assign) and any(
                isinstance(t, ast.Name) and t.id == name for t in node.targets
            ):
                got = self.resolve(mod, fn, node.value, depth + 1)
                if got is None:
                    return None
                found |= got
        return found or None

    def _from_callers(self, fn, param: str, depth: int) -> set[str] | None:
        args = fn.args.posonlyargs + fn.args.args
        names = [a.arg for a in args]
        offset = 1 if names and names[0] in ("self", "cls") else 0
        index = names.index(param) - offset if param in names else None
        found: set[str] = set()
        callers = self.calls.get(fn.name, [])
        for mod, call in callers:
            expr = next((k.value for k in call.keywords if k.arg == param), None)
            if expr is None and index is not None and 0 <= index < len(call.args):
                expr = call.args[index]
            if expr is None:
                continue  # the caller keeps the default
            got = self.resolve(mod, _owner(mod.tree, call), expr, depth + 1)
            if got is None:
                return None
            found |= got
        return found or None


def sent_kinds() -> Scan:
    """Every notification kind the app sends, with the places that send it."""
    reader = Reader()
    scan = Scan()
    for mod in reader.modules.values():
        for node in ast.walk(mod.tree):
            if not isinstance(node, ast.Call):
                continue
            name = _call_name(node)
            expr = None
            if name == "notify_user":
                expr = node.args[2] if len(node.args) > 2 else None
                expr = next((k.value for k in node.keywords if k.arg == "kind"), expr)
            elif name == "Notification":
                expr = next((k.value for k in node.keywords if k.arg == "kind"), None)
            if expr is None or mod.name == "app.services.inbox":
                continue  # inbox.py is the sender itself (notify_user writes what it is given)
            where = f"{mod.name}:{node.lineno}"
            kinds = reader.resolve(mod, _owner(mod.tree, node), expr)
            if kinds is None:
                scan.unreadable.append(f"{where}  {ast.unparse(expr)}")
                continue
            for kind in kinds:
                scan.kinds.setdefault(kind, set()).add(where)
    return scan
