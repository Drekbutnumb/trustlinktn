import logging
import os
import socket
import subprocess
import time
from pathlib import Path

from app.core.config import get_settings

logger = logging.getLogger(__name__)
WINDOWS = os.name == "nt"
SCRIPT_NAME = "services.ps1" if WINDOWS else "services.sh"
SCRIPT = Path(__file__).resolve().parents[3] / "scripts" / SCRIPT_NAME
_checked = False


def _port_open(host: str, port: int) -> bool:
    try:
        with socket.create_connection((host, port), timeout=1):
            return True
    except OSError:
        return False


def ensure_dev_services() -> None:
    global _checked
    if _checked:
        return
    _checked = True
    settings = get_settings()
    if (
        settings.app_env != "dev"
        or os.environ.get("TRUSTLINK_AUTOSTART", "1") == "0"
        or not SCRIPT.exists()
        or _port_open(settings.postgres_host, settings.postgres_port)
    ):
        return
    logger.warning(
        "dev services not running: starting them (%s)...",
        "WSL Ubuntu" if WINDOWS else "docker compose",
    )
    command = (
        ["powershell", "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", str(SCRIPT), "start"]
        if WINDOWS
        else ["bash", str(SCRIPT), "start"]
    )
    try:
        subprocess.run(
            command,
            capture_output=True,
            timeout=180,
            check=False,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        logger.warning("could not start dev services: %r", exc)
        return
    for _ in range(30):
        if _port_open(settings.postgres_host, settings.postgres_port):
            return
        time.sleep(1)
    logger.warning(
        "dev services did not come up; run %s to see why",
        "services-start.cmd" if WINDOWS else "scripts/services.sh start",
    )
