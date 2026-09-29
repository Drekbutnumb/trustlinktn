"""Dev convenience on Windows: start the WSL services automatically when needed.

Anything that uses the database (API server, worker, tests, migrations, CLI) imports
app.db, which calls ensure_dev_services(). If Postgres isn't reachable, we run
scripts/services.ps1 start (Docker Engine in WSL Ubuntu) and wait until it's ready.
The script's idle watcher stops everything again after 30 min without connections.

Does nothing outside Windows, outside APP_ENV=dev, or with TRUSTLINK_AUTOSTART=0.
"""

import logging
import os
import socket
import subprocess
import time
from pathlib import Path

from app.core.config import get_settings

logger = logging.getLogger(__name__)
SCRIPT = Path(__file__).resolve().parents[3] / "scripts" / "services.ps1"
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
        os.name != "nt"
        or settings.app_env != "dev"
        or os.environ.get("TRUSTLINK_AUTOSTART", "1") == "0"
        or not SCRIPT.exists()
        or _port_open(settings.postgres_host, settings.postgres_port)
    ):
        return
    logger.warning("dev services not running: starting them in WSL (Ubuntu)...")
    try:
        subprocess.run(
            [
                "powershell",
                "-NoProfile",
                "-ExecutionPolicy",
                "Bypass",
                "-File",
                str(SCRIPT),
                "start",
            ],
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
    logger.warning("dev services did not come up; run services-start.cmd to see why")
