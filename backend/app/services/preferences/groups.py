import json
import string
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

DATA = Path(__file__).parent / "data" / "notification_groups.json"
LANGUAGES = ("fr", "ar", "en")
DEFAULT_LANGUAGE = "fr"
CHANNELS = ("app", "whatsapp", "email", "push")
EXTERNAL_CHANNELS = ("whatsapp", "email", "push")
BELL_TWINS = ("push",)
AUDIENCES = ("buyer", "store")


@dataclass(frozen=True)
class Group:
    code: str
    audience: str
    kinds: tuple[str, ...]
    defaults: dict[str, bool]
    locked: tuple[str, ...]
    text: dict[str, str]
    kind_text: dict[str, dict[str, str]] = field(default_factory=dict)

    def sentences(self, kind: str) -> dict[str, str]:
        return self.kind_text.get(kind) or self.text

    def numbers_of(self, kind: str) -> set[str]:
        return {
            name
            for text in self.kind_text.get(kind, {}).values()
            for _, name, _, _ in string.Formatter().parse(text)
            if name
        }


@dataclass(frozen=True)
class FixedKind:
    kind: str
    defaults: dict[str, bool]
    text: dict[str, str]
    ignores_quiet_hours: bool = False


@dataclass(frozen=True)
class Catalog:
    groups: dict[str, tuple[Group, ...]]
    fixed: dict[str, FixedKind]
    own_sender: frozenset[str]
    bell_only: dict[str, str] = field(default_factory=dict)
    frame: dict[str, dict[str, str]] = field(default_factory=dict)
    generic: dict[str, str] = field(default_factory=dict)
    index: dict[str, dict[str, str]] = field(default_factory=dict)


@lru_cache
def catalog() -> Catalog:
    raw = json.loads(DATA.read_text(encoding="utf-8"))
    groups: dict[str, tuple[Group, ...]] = {}
    index: dict[str, dict[str, str]] = {}
    for audience in AUDIENCES:
        rows = []
        for g in raw["audiences"][audience]:
            row = Group(
                code=g["code"],
                audience=audience,
                kinds=tuple(g["kinds"]),
                defaults={c: bool(g["defaults"][c]) for c in CHANNELS},
                locked=tuple(g.get("locked", [])),
                text=dict(g["text"]),
                kind_text={k: dict(v) for k, v in g.get("kind_text", {}).items()},
            )
            rows.append(row)
            for kind in row.kinds:
                index.setdefault(kind, {})[audience] = row.code
        groups[audience] = tuple(rows)
    fixed = {
        kind: FixedKind(
            kind=kind,
            defaults={c: bool(v["defaults"][c]) for c in CHANNELS},
            text=dict(v["text"]),
            ignores_quiet_hours=bool(v.get("ignores_quiet_hours", False)),
        )
        for kind, v in raw.get("fixed", {}).items()
    }
    return Catalog(
        groups=groups,
        fixed=fixed,
        own_sender=frozenset(raw.get("own_sender", [])),
        bell_only=dict(raw.get("bell_only", {})),
        frame=dict(raw["frame"]),
        generic=dict(raw["generic"]),
        index=index,
    )


def groups_of(audience: str) -> tuple[Group, ...]:
    return catalog().groups[audience]


def group_by_code(audience: str, code: str) -> Group | None:
    return next((g for g in groups_of(audience) if g.code == code), None)


def groups_for_kind(kind: str) -> dict[str, str]:
    return catalog().index.get(kind, {})


def all_kinds() -> set[str]:
    return set(catalog().index) | set(catalog().fixed)


def bell_only_kinds() -> set[str]:
    return set(catalog().bell_only)


def sentence(texts: dict[str, str], language: str) -> str:
    return texts.get(language) or texts[DEFAULT_LANGUAGE]
