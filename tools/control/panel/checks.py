from panel.config import BY_KEY
from panel.helpdocs import solved

GB = 1024**3


def _w(wid: str, level: str, fr: str, en: str, fix: dict | None = None) -> dict:
    return {"id": wid, "level": level, "text": {"fr": fr, "en": en}, "fix": fix}


def _fix(action: str, fr: str, en: str, arg: str | None = None, confirm: dict | None = None) -> dict:
    return {"action": action, "arg": arg, "label": {"fr": fr, "en": en}, "confirm": confirm}


def warnings(f: dict) -> list[dict]:
    out = []
    pieces = f.get("pieces", {})

    def state(key: str) -> str:
        return pieces.get(key, {}).get("state", "stopped")

    services_down = [k for k in ("postgres", "redis", "storage") if state(k) != "running"]
    app_wanted = any(pieces.get(k, {}).get("wanted") for k in ("api", "worker"))
    if not f.get("docker_awake") and app_wanted:
        out.append(
            _w(
                "docker_asleep",
                "error",
                "Docker est arrêté : la base, Redis et le stockage ne tournent pas.",
                "Docker is stopped: the database, Redis and storage are not running.",
                _fix("start_services", "Démarrer les services", "Start the services"),
            )
        )
    elif services_down and app_wanted:
        names = ", ".join(BY_KEY[k].name["fr"] for k in services_down)
        out.append(
            _w(
                "services_down",
                "error",
                f"Services arrêtés alors que l'API ou le worker en ont besoin : {names}.",
                f"Services stopped while the API or worker need them: {names}.",
                _fix("start_services", "Démarrer les services", "Start the services"),
            )
        )

    for key, p in pieces.items():
        name = BY_KEY[key].name
        if p.get("state") == "error":
            reason = p.get("reason") or ""
            fr = {
                "exit": f"{name['fr']} s'est arrêté tout seul (code {p.get('exit')}).",
                "no_answer": f"{name['fr']} tourne mais ne répond pas sur le port {BY_KEY[key].port}.",
                "unhealthy": f"{name['fr']} est en mauvaise santé (Docker).",
                "unknown": f"{name['fr']} s'est arrêté tout seul (code de sortie inconnu).",
            }.get(reason, f"{name['fr']} est en erreur.")
            en = {
                "exit": f"{name['en']} stopped by itself (exit code {p.get('exit')}).",
                "no_answer": f"{name['en']} runs but does not answer on port {BY_KEY[key].port}.",
                "unhealthy": f"{name['en']} is unhealthy (Docker).",
                "unknown": f"{name['en']} stopped by itself (exit code unknown).",
            }.get(reason, f"{name['en']} has an error.")
            out.append(
                _w(
                    f"crashed:{key}",
                    "error",
                    fr + " Regardez ses journaux.",
                    en + " Check its logs.",
                    _fix("restart", "Redémarrer", "Restart", key),
                )
            )
        if p.get("state") == "external":
            owner = p.get("owner") or {}
            who = f"{owner.get('name', '?')} (pid {owner.get('pid', '?')})"
            port = BY_KEY[key].port
            fix = None
            if owner.get("own"):
                fix = _fix(
                    "free_port",
                    "Libérer le port",
                    "Free the port",
                    str(port),
                    confirm={
                        "fr": f"Arrêter {who} ? Le panneau ne l'a pas lancé.",
                        "en": f"Stop {who}? The panel did not start it.",
                    },
                )
            out.append(
                _w(
                    f"port_busy:{port}",
                    "warn",
                    f"Le port {port} ({name['fr']}) est pris par {who}, pas lancé par le panneau.",
                    f"Port {port} ({name['en']}) is taken by {who}, not started by the panel.",
                    fix,
                )
            )

    mig = f.get("migrations") or {}
    if mig.get("behind"):
        out.append(
            _w(
                "migrations_behind",
                "warn",
                f"La base est en retard de {mig['behind']} migration(s) (actuelle {mig.get('current') or 'aucune'}, dernière {', '.join(mig.get('heads', []))}).",
                f"The database is {mig['behind']} migration(s) behind (current {mig.get('current') or 'none'}, latest {', '.join(mig.get('heads', []))}).",
                _fix("migrate", "Mettre à jour la base", "Upgrade the database"),
            )
        )

    ob = f.get("outbox") or {}
    if ob.get("pending") and state("worker") != "running":
        out.append(
            _w(
                "worker_jobs_waiting",
                "error",
                f"{ob['pending']} tâche(s) attendent et le worker ne tourne pas (preuves, notifications...).",
                f"{ob['pending']} job(s) are waiting and the worker is not running (evidence, notifications...).",
                _fix("start", "Démarrer le worker", "Start the worker", "worker"),
            )
        )
    if ob.get("failed"):
        out.append(
            _w(
                "outbox_failed",
                "warn",
                f"{ob['failed']} tâche(s) ont échoué 5 fois (outbox). Voir les journaux du worker.",
                f"{ob['failed']} job(s) failed 5 times (outbox). See the worker logs.",
                _fix("logs", "Journaux du worker", "Worker logs", "worker"),
            )
        )

    ai = f.get("ai_errors") or {}
    if ai.get("count"):
        out.append(
            _w(
                "ai_errors",
                "warn",
                f"Le fournisseur d'IA externe a renvoyé {ai['count']} erreur(s) récemment ({ai.get('kind', '')}). L'app continue avec les modèles internes.",
                f"The external AI provider returned {ai['count']} error(s) recently ({ai.get('kind', '')}). The app goes on with the internal models.",
                _fix("logs", "Voir les journaux", "See the logs", ai.get("piece", "api")),
            )
        )

    disk = f.get("disk_free")
    if disk is not None and disk < 5 * GB:
        out.append(
            _w(
                "low_disk",
                "error",
                f"Disque presque plein : {disk / GB:.1f} Go libres.",
                f"Disk almost full: {disk / GB:.1f} GB free.",
            )
        )
    mem = f.get("mem_available")
    if mem is not None and mem < 1.2 * GB:
        out.append(
            _w(
                "low_ram",
                "warn",
                f"Mémoire basse : {mem / GB:.1f} Go disponibles. Arrêtez l'émulateur ou Expo si besoin.",
                f"Low memory: {mem / GB:.1f} GB available. Stop the emulator or Expo if needed.",
            )
        )
    bat = f.get("battery")
    if bat is not None and bat < 20 and not f.get("on_power"):
        out.append(_w("low_battery", "warn", f"Batterie à {bat} %. Branchez le chargeur.", f"Battery at {bat}%. Plug in the charger."))

    build = f.get("build") or {}
    if state("website") == "running" and build.get("e2e"):
        out.append(
            _w(
                "e2e_build",
                "error",
                "Le site tourne avec une version faite pour les tests (API :8001), pas pour la démo.",
                "The website runs a build made for the tests (API :8001), not for the demo.",
                _fix("restart", "Reconstruire et redémarrer", "Rebuild and restart", "website"),
            )
        )
    elif state("website") == "running" and build.get("stale") and f.get("website_mode") != "dev":
        out.append(
            _w(
                "build_stale",
                "info",
                "Le code du site a changé depuis la dernière construction : la version affichée est ancienne.",
                "The website code changed since the last build: what you see is an old version.",
                _fix("restart", "Reconstruire et redémarrer", "Rebuild and restart", "website"),
            )
        )

    snap = f.get("snapshot") or {}
    if snap.get("exists") is False:
        out.append(
            _w(
                "snapshot_missing",
                "info",
                "Aucune sauvegarde de la démo (data/demo-snapshot.dump).",
                "No demo snapshot yet (data/demo-snapshot.dump).",
                _fix("snapshot", "Faire une sauvegarde", "Take a snapshot") if state("postgres") == "running" else None,
            )
        )
    elif snap.get("older_than_seed"):
        out.append(
            _w(
                "snapshot_older_than_seed",
                "warn",
                "La sauvegarde de la démo est plus ancienne que le dernier remplissage (seed).",
                "The demo snapshot is older than the last seed.",
                _fix("snapshot", "Refaire la sauvegarde", "Take a new snapshot") if state("postgres") == "running" else None,
            )
        )
    elif snap.get("age_hours", 0) >= 12:
        out.append(
            _w(
                "snapshot_old",
                "info",
                f"La sauvegarde de la démo a {snap['age_hours']} h : ses délais sont comptés depuis ce moment.",
                f"The demo snapshot is {snap['age_hours']} h old: its deadlines count from that time.",
            )
        )
    seen_known = set()
    for hit in f.get("known") or []:
        e = hit["entry"]
        if solved(e, {"pieces": pieces, "migrations": f.get("migrations"), "db_ok": pieces.get("postgres", {}).get("state") == "running"}):
            continue
        if e["id"] in seen_known:
            continue
        seen_known.add(e["id"])
        fx = None
        if e.get("fix"):
            fx = _fix(e["fix"]["action"], "Réparer", "Fix", e["fix"].get("arg"))
            if e["fix"]["action"] == "free_port":
                fx["confirm"] = {"fr": "Arrêter le programme qui tient ce port ?", "en": "Stop the program holding this port?"}
        out.append(
            _w(
                f"known:{e['id']}:{hit['piece']}",
                "warn",
                f"{e['title']['fr']} ({hit['piece']}) — {e['means']['fr']}",
                f"{e['title']['en']} ({hit['piece']}) — {e['means']['en']}",
                fx,
            )
        )
    order = {"error": 0, "warn": 1, "info": 2}
    return sorted(out, key=lambda w: order[w["level"]])
