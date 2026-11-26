from panel import guard, safety

PREFIX = "security"
TAB = {"label": {"fr": "Sécurité", "en": "Safety"}, "order": 99}


def get(monitor, path: str, q: dict):
    if path == "/api/security":
        st = safety.state()
        return {
            "freeze": st["freeze"],
            "freeze_since": st["freeze_since"],
            "pin": safety.locked(),
            "alerts": monitor.settings.data.get("alerts", True),
            "offline": guard.offline_state(),
        }
    return None
