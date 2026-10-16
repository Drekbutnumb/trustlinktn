"""The groups of notifications (ACC-4): what the settings page lists, as data.

`data/notification_groups.json` holds, for a buyer and for a store, the groups (`orders`, `msgs`,
`disputes`...), the notification kinds each one covers, the drawn default of each channel (`app` =
the bell, `whatsapp`, `email`, `push` = the phone app, on everywhere by default: the phone asks
first), the channels that cannot be switched off (a dispute is always shown
in the app) and a short neutral sentence per language for the messages sent outside the app.
Adding a kind to a group, or a group, is editing that file.

A group may give one of its kinds its own sentence (`kind_text`) when the group's would not be
true of it (a ticket answer in `msgs`); that sentence may hold numbers of the notification
(`{name}`: the morning summary), the only payload that ever leaves the app. A kind outside every
group keeps its old behaviour (a bell row, nothing else), except the `fixed` kinds, which are sent
on the channels the file names (the sign-in alert has no group: the one switch that governs it is
`preferences.security.alert_new_sign_in`). A kind that stays in the bell on purpose is named in
`bell_only` with the reason (nothing is sent outside the app for it): every kind the code sends is
in a group, `fixed` or `bell_only`, and a test fails when it is not.
"""

import json
import string
from dataclasses import dataclass, field
from functools import lru_cache
from pathlib import Path

DATA = Path(__file__).parent / "data" / "notification_groups.json"
LANGUAGES = ("fr", "ar", "en")
DEFAULT_LANGUAGE = "fr"
# `push`: the phone app's notifications (Expo), sent only to a phone registered with a live sign-in
# (services/push).
CHANNELS = ("app", "whatsapp", "email", "push")
EXTERNAL_CHANNELS = ("whatsapp", "email", "push")
# Channels that follow the bell row even for a kind a dedicated sender tells outside the app
# (`own_sender`): the push is the bell on her phone, the dedicated sender never sends it.
BELL_TWINS = ("push",)
AUDIENCES = ("buyer", "store")


@dataclass(frozen=True)
class Group:
    code: str
    audience: str
    kinds: tuple[str, ...]
    defaults: dict[str, bool]  # channel -> the drawn default
    locked: tuple[str, ...]  # channels that are always on
    text: dict[str, str]  # language -> the neutral sentence sent outside the app
    # kind -> language -> its own sentence, where the group's `text` would not be true of it
    kind_text: dict[str, dict[str, str]] = field(default_factory=dict)

    def sentences(self, kind: str) -> dict[str, str]:
        """The sentences (by language) sent outside the app for one kind of this group."""
        return self.kind_text.get(kind) or self.text

    def numbers_of(self, kind: str) -> set[str]:
        """The names a kind's own sentences ask for (`{orders_to_confirm}`): numbers of the
        notification's payload, put in the message sent outside the app."""
        return {
            name
            for text in self.kind_text.get(kind, {}).values()
            for _, name, _, _ in string.Formatter().parse(text)
            if name
        }


@dataclass(frozen=True)
class FixedKind:
    """A kind with no group: its channels do not depend on her choices."""

    kind: str
    defaults: dict[str, bool]
    text: dict[str, str]
    # A security alert: sent at once, even inside her quiet hours (every other notice waits).
    ignores_quiet_hours: bool = False


@dataclass(frozen=True)
class Catalog:
    groups: dict[str, tuple[Group, ...]]  # audience -> its groups, in the drawn order
    fixed: dict[str, FixedKind]
    own_sender: frozenset[str]  # kinds a dedicated sender already tells outside the app
    bell_only: dict[str, str] = field(default_factory=dict)  # kind -> why it never leaves the app
    frame: dict[str, dict[str, str]] = field(default_factory=dict)  # language -> sms/subject/body
    generic: dict[str, str] = field(default_factory=dict)  # the sentence when no group has one
    # kind -> {audience: group code}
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
    """{audience: group code} for a kind ({} when no group covers it)."""
    return catalog().index.get(kind, {})


def all_kinds() -> set[str]:
    return set(catalog().index) | set(catalog().fixed)


def bell_only_kinds() -> set[str]:
    """Kinds that stay in the bell on purpose (named in the file with the reason)."""
    return set(catalog().bell_only)


def sentence(texts: dict[str, str], language: str) -> str:
    """The neutral sentence in the account's language (French when it is missing)."""
    return texts.get(language) or texts[DEFAULT_LANGUAGE]
