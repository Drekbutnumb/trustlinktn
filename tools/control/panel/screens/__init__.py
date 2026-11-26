import importlib
import pkgutil

_modules: list = []


def modules() -> list:
    if not _modules:
        for info in sorted(pkgutil.iter_modules(__path__), key=lambda m: m.name):
            mod = importlib.import_module(f"{__name__}.{info.name}")
            if hasattr(mod, "TAB") and hasattr(mod, "PREFIX"):
                _modules.append(mod)
        _modules.sort(key=lambda m: m.TAB.get("order", 100))
    return _modules


def tabs() -> list[dict]:
    return [{**m.TAB, "id": m.PREFIX} for m in modules()]


def _owner(path: str):
    for m in modules():
        base = f"/api/{m.PREFIX}"
        if path == base or path.startswith(base + "/"):
            return m
    return None


def get(monitor, path: str, q: dict):
    m = _owner(path)
    return m.get(monitor, path, q) if m and hasattr(m, "get") else None


def post(monitor, path: str, body: dict):
    m = _owner(path)
    return m.post(monitor, path, body) if m and hasattr(m, "post") else None
