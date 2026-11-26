import os
import subprocess
from dataclasses import dataclass, field
from pathlib import Path

HERE = Path(__file__).resolve().parent
PANEL = HERE.parent
HOME = Path.home()
HOST = "127.0.0.1"
PORT = int(os.environ.get("TRUSTLINK_PANEL_PORT", "9000"))


def find_root() -> Path:
    env = os.environ.get("TRUSTLINK_ROOT")
    if env:
        return Path(env).resolve()
    repo = PANEL.parents[1]
    if (repo / ".git").is_file():
        try:
            out = subprocess.run(
                ["git", "-C", str(repo), "worktree", "list", "--porcelain"], capture_output=True, text=True, timeout=10, check=False
            ).stdout
            first = next((ln.split(" ", 1)[1] for ln in out.splitlines() if ln.startswith("worktree ")), None)
            if first:
                return Path(first)
        except (subprocess.SubprocessError, FileNotFoundError):
            pass
    return repo


ROOT = find_root()
VAR = Path(os.environ.get("TRUSTLINK_PANEL_VAR", str(PANEL / "var")))
LOGS = VAR / "logs"
RUN = VAR / "run"
STATIC = PANEL / "static"
DATA = PANEL / "data"
SDK = HOME / "Android" / "Sdk"

EXTRA_PATH = [
    str(HOME / ".local" / "share" / "fnm" / "aliases" / "default" / "bin"),
    str(HOME / ".local" / "bin"),
    str(SDK / "platform-tools"),
    str(SDK / "emulator"),
]


def child_env(extra: dict[str, str] | None = None) -> dict[str, str]:
    env = dict(os.environ)
    parts = [p for p in EXTRA_PATH if Path(p).exists()] + env.get("PATH", "/usr/bin:/bin").split(":")
    seen, path = set(), []
    for p in parts:
        if p and p not in seen:
            seen.add(p)
            path.append(p)
    env["PATH"] = ":".join(path)
    env.pop("VIRTUAL_ENV", None)
    env["TRUSTLINK_AUTOSTART"] = "0"
    if extra:
        env.update(extra)
    return env


@dataclass(frozen=True)
class Piece:
    key: str
    kind: str
    name: dict[str, str]
    port: int | None = None
    service: str | None = None
    cwd: str | None = None
    health: str | None = None
    grace: int = 60
    about: dict[str, str] = field(default_factory=dict)
    needs: tuple[str, ...] = ()


PIECES: list[Piece] = [
    Piece(
        "postgres",
        "docker",
        {"fr": "Postgres", "en": "Postgres"},
        5432,
        service="postgres",
        about={"fr": "La base de données (Docker).", "en": "The database (Docker)."},
    ),
    Piece(
        "redis",
        "docker",
        {"fr": "Redis", "en": "Redis"},
        6379,
        service="redis",
        about={"fr": "Files de tâches, codes, caches (Docker).", "en": "Job queue, codes, caches (Docker)."},
    ),
    Piece(
        "storage",
        "docker",
        {"fr": "SeaweedFS", "en": "SeaweedFS"},
        8333,
        service="storage",
        about={"fr": "Le stockage des preuves et photos (S3, Docker).", "en": "Evidence and photo storage (S3, Docker)."},
    ),
    Piece(
        "api",
        "proc",
        {"fr": "API", "en": "API"},
        8000,
        cwd="backend",
        health="http://127.0.0.1:8000/health/live",
        grace=90,
        about={"fr": "Le backend FastAPI.", "en": "The FastAPI backend."},
        needs=("postgres", "redis", "storage"),
    ),
    Piece(
        "worker",
        "proc",
        {"fr": "Worker", "en": "Worker"},
        None,
        cwd="backend",
        grace=90,
        about={
            "fr": "Les tâches de fond (preuves, notifications, outbox). Il ne se recharge pas tout seul : redémarrez-le après un changement du backend.",
            "en": "Background jobs (evidence, notifications, outbox). It does not hot-reload: restart it after backend changes.",
        },
        needs=("postgres", "redis", "storage"),
    ),
    Piece(
        "website",
        "proc",
        {"fr": "Site web", "en": "Website"},
        3000,
        cwd="frontend",
        health="http://127.0.0.1:3000/",
        grace=420,
        about={"fr": "Le site Next.js (version de production).", "en": "The Next.js website (production build)."},
        needs=("api",),
    ),
    Piece(
        "expo",
        "proc",
        {"fr": "Expo / Metro", "en": "Expo / Metro"},
        8081,
        cwd="mobile",
        health="http://127.0.0.1:8081/status",
        grace=180,
        about={"fr": "Le serveur de l'application téléphone (Expo Go).", "en": "The phone app server (Expo Go)."},
        needs=("api",),
    ),
    Piece(
        "emulator",
        "proc",
        {"fr": "Émulateur Android", "en": "Android emulator"},
        None,
        grace=240,
        about={
            "fr": "Le téléphone virtuel (medium_phone), relié par adb reverse.",
            "en": "The virtual phone (medium_phone), linked with adb reverse.",
        },
    ),
]

BREAKS = {
    "postgres": {
        "fr": "Sans elle : l'API, le worker et tout le site s'arrêtent (connexion, litiges, commandes).",
        "en": "Without it: the API, the worker and the whole website stop (sign-in, disputes, orders).",
    },
    "redis": {
        "fr": "Sans lui : codes SMS, limites et tâches de fond ne marchent plus ; le worker s'arrête.",
        "en": "Without it: SMS codes, rate limits and background jobs stop working; the worker stops.",
    },
    "storage": {
        "fr": "Sans lui : impossible d'envoyer ou de voir des photos et des preuves.",
        "en": "Without it: photos and evidence cannot be uploaded or viewed.",
    },
    "api": {
        "fr": "Sans elle : le site et l'application n'ont plus de données ; rien ne marche.",
        "en": "Without it: the website and the phone app get no data; nothing works.",
    },
    "worker": {
        "fr": "Sans lui : preuves non vérifiées, notifications non envoyées, délais qui ne passent pas.",
        "en": "Without it: evidence is not checked, notifications are not sent, deadlines do not pass.",
    },
    "website": {
        "fr": "Sans lui : pas de site, donc pas de boutique ni de modérateur sur la scène.",
        "en": "Without it: no website, so no store and no moderator on the stage.",
    },
    "expo": {"fr": "Sans lui : l'application ne se charge pas dans Expo Go.", "en": "Without it: the phone app does not load in Expo Go."},
    "emulator": {
        "fr": "Sans lui : pas de téléphone virtuel (utilisez votre vrai téléphone en USB).",
        "en": "Without it: no virtual phone (use your real phone on USB).",
    },
}
BY_KEY = {p.key: p for p in PIECES}
DOCKER = [p for p in PIECES if p.kind == "docker"]
REVERSE_PORTS = (8000, 3000, 8333, 8081)
AVD = os.environ.get("TRUSTLINK_AVD", "medium_phone")

PRESETS = {
    "jury": {
        "name": {"fr": "Démo jury", "en": "Jury demo"},
        "pieces": ["postgres", "redis", "storage", "api", "worker", "website", "expo", "emulator"],
    },
    "site": {"name": {"fr": "Site seul", "en": "Website only"}, "pieces": ["postgres", "redis", "storage", "api", "worker", "website"]},
    "phone": {"name": {"fr": "Téléphone", "en": "Phone"}, "pieces": ["postgres", "redis", "storage", "api", "worker", "expo", "emulator"]},
    "backend": {"name": {"fr": "Backend seul", "en": "Backend only"}, "pieces": ["postgres", "redis", "storage", "api", "worker"]},
}
START_ORDER = ["postgres", "redis", "storage", "api", "worker", "website", "expo", "emulator"]
