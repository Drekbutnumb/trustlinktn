import time

from panel import helpdocs, system
from panel.config import BY_KEY, DOCKER, ROOT

GB = 1024**3
REQUIRED_ENV = [
    "POSTGRES_USER",
    "POSTGRES_PASSWORD",
    "POSTGRES_DB",
    "REDIS_PASSWORD",
    "S3_ACCESS_KEY",
    "S3_SECRET_KEY",
    "IDENTIFIER_HMAC_KEY",
    "ENCRYPTION_KEYS",
    "JWT_SECRET",
]
AI_KEYS = ["GEMINI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY"]


def t(fr: str, en: str) -> dict:
    return {"fr": fr, "en": en}


def fix(action: str, fr: str, en: str, arg: str | None = None, confirm: dict | None = None) -> dict:
    return {"action": action, "arg": arg, "label": t(fr, en), "confirm": confirm}


def check(cid: str, label: dict, status: str, cause: dict | None = None, fix_: dict | None = None, manual: dict | None = None) -> dict:
    return {"id": cid, "label": label, "status": status, "cause": cause or t("", ""), "fix": fix_, "manual": manual}


def run(monitor) -> dict:
    started = time.time()
    monitor.refresh()
    monitor._slow_loop()
    pieces = monitor.fast
    slow = monitor.slow
    out = []

    env_path = ROOT / ".env"
    env = system.read_env()
    if not env_path.exists():
        out.append(
            check(
                "env_file",
                t("Fichier .env", ".env file"),
                "fail",
                t("Le fichier .env n'existe pas : l'API ne peut pas démarrer.", "There is no .env file: the API cannot start."),
                manual=t(
                    "Copiez .env.example en .env puis remplissez chaque secret : `cp .env.example .env`.",
                    "Copy .env.example to .env, then fill every secret: `cp .env.example .env`.",
                ),
            )
        )
    else:
        missing = [k for k in REQUIRED_ENV if not env.get(k)]
        if missing:
            out.append(
                check(
                    "env_keys",
                    t("Clés du .env", ".env keys"),
                    "fail",
                    t(f"Clés vides dans .env : {', '.join(missing)}.", f"Empty keys in .env: {', '.join(missing)}."),
                    manual=t(
                        "Remplissez ces clés dans .env (voir .env.example), puis redémarrez l'API et le worker.",
                        "Fill these keys in .env (see .env.example), then restart the API and the worker.",
                    ),
                )
            )
        else:
            out.append(
                check(
                    "env_keys",
                    t("Clés du .env", ".env keys"),
                    "ok",
                    t("Toutes les clés nécessaires sont remplies.", "Every needed key is filled."),
                )
            )

    tools = helpdocs.has_tools()
    for key, action, fr, en in (
        ("backend_venv", "install_backend", "Paquets Python du backend", "Backend Python packages"),
        ("frontend_modules", "install_frontend", "Modules du site", "Website modules"),
        ("mobile_modules", "install_mobile", "Modules de l'application", "Phone app modules"),
    ):
        if tools[key]:
            out.append(check(key, t(fr, en), "ok", t("Installés.", "Installed.")))
        else:
            out.append(check(key, t(fr, en), "fail", t("Pas installés.", "Not installed."), fix(action, "Installer", "Install")))

    if not monitor.awake:
        out.append(
            check(
                "docker",
                t("Docker", "Docker"),
                "fail",
                t(
                    "Docker est arrêté : la base, Redis et le stockage ne tournent pas.",
                    "Docker is stopped: the database, Redis and storage are not running.",
                ),
                fix("start_services", "Démarrer les services", "Start the services"),
                t(
                    "Si ça ne marche pas : `sudo systemctl start docker`, puis réessayez.",
                    "If that does not work: `sudo systemctl start docker`, then try again.",
                ),
            )
        )
    for p in DOCKER:
        st = pieces.get(p.key, {}).get("state")
        if st == "running":
            out.append(check(p.key, p.name, "ok", t("En marche et en bonne santé.", "Running and healthy.")))
        elif monitor.awake:
            out.append(
                check(
                    p.key,
                    p.name,
                    "fail",
                    t(f"{p.name['fr']} ne tourne pas ({st}).", f"{p.name['en']} is not running ({st})."),
                    fix("start_services", "Démarrer les services", "Start the services"),
                )
            )

    db_ok = False
    if pieces.get("postgres", {}).get("state") == "running":
        r = system.psql("SELECT 1")
        db_ok = r.ok and r.out.strip() == "1"
        if db_ok:
            out.append(
                check("db", t("Base de données joignable", "Database reachable"), "ok", t("La base répond.", "The database answers."))
            )
        else:
            out.append(
                check(
                    "db",
                    t("Base de données joignable", "Database reachable"),
                    "fail",
                    t("Postgres tourne mais ne répond pas aux requêtes.", "Postgres runs but does not answer queries."),
                    fix("restart", "Redémarrer Postgres", "Restart Postgres", "postgres"),
                    t(f"Détail : {r.err[-200:]}", f"Detail: {r.err[-200:]}"),
                )
            )

    mig = slow.get("migrations") or {}
    if db_ok and mig.get("known"):
        if mig.get("behind"):
            out.append(
                check(
                    "migrations",
                    t("Migrations", "Migrations"),
                    "fail",
                    t(
                        f"La base est en retard de {mig['behind']} migration(s) : le code attend des tables ou colonnes qui n'existent pas encore.",
                        f"The database is {mig['behind']} migration(s) behind: the code expects tables or columns that do not exist yet.",
                    ),
                    fix("migrate", "Mettre à jour la base", "Upgrade the database"),
                )
            )
        elif mig.get("current") not in mig.get("heads", []):
            out.append(
                check(
                    "migrations",
                    t("Migrations", "Migrations"),
                    "warn",
                    t(
                        f"La base est à {mig.get('current')}, une version que cette branche ne connaît pas (autre branche ?).",
                        f"The database is at {mig.get('current')}, a version this branch does not know (another branch?).",
                    ),
                    manual=t(
                        "Revenez sur la branche qui a cette migration, ou restaurez une sauvegarde de la démo.",
                        "Go back to the branch that has this migration, or restore a demo snapshot.",
                    ),
                )
            )
        else:
            out.append(
                check(
                    "migrations",
                    t("Migrations", "Migrations"),
                    "ok",
                    t(f"À jour ({mig.get('current')}).", f"Up to date ({mig.get('current')})."),
                )
            )

    for key in ("api", "worker", "website"):
        p = pieces.get(key, {})
        st = p.get("state")
        name = BY_KEY[key].name
        if st == "running":
            out.append(check(key, name, "ok", t("En marche.", "Running.")))
        elif st == "external":
            owner = p.get("owner") or {}
            out.append(
                check(
                    key,
                    name,
                    "warn",
                    t(
                        f"Le port {BY_KEY[key].port} est pris par {owner.get('name', '?')} (pid {owner.get('pid', '?')}), pas lancé par le panneau.",
                        f"Port {BY_KEY[key].port} is taken by {owner.get('name', '?')} (pid {owner.get('pid', '?')}), not started by the panel.",
                    ),
                    fix(
                        "free_port",
                        "Libérer le port",
                        "Free the port",
                        str(BY_KEY[key].port),
                        confirm=t("Arrêter ce programme ? Le panneau ne l'a pas lancé.", "Stop this program? The panel did not start it."),
                    )
                    if owner.get("own")
                    else None,
                )
            )
        elif st in ("starting", "building"):
            out.append(check(key, name, "info", t("En train de démarrer.", "Starting.")))
        else:
            reason = {
                "exit": t(f"arrêté tout seul (code {p.get('exit')})", f"stopped by itself (exit code {p.get('exit')})"),
                "unknown": t("arrêté tout seul (code inconnu)", "stopped by itself (exit code unknown)"),
                "no_answer": t("ne répond pas", "does not answer"),
            }.get(p.get("reason"), t("arrêté", "stopped"))
            status = "fail" if st == "error" or key == "api" else "warn"
            out.append(
                check(
                    key,
                    name,
                    status,
                    t(f"{name['fr']} : {reason['fr']}.", f"{name['en']}: {reason['en']}."),
                    fix("restart" if st == "error" else "start", "Démarrer", "Start", key),
                )
            )

    if pieces.get("api", {}).get("state") == "running" and db_ok:
        code = system.http_status("http://127.0.0.1:8000/api/v1/dev/personas", timeout=5)
        if code == 200:
            out.append(
                check(
                    "demo_tools",
                    t("Outils de démo", "Demo tools"),
                    "ok",
                    t("Actifs (connexion en un clic, boîte des codes).", "On (one-click sign-in, codes inbox)."),
                )
            )
        else:
            out.append(
                check(
                    "demo_tools",
                    t("Outils de démo", "Demo tools"),
                    "warn",
                    t(
                        "Les outils de démo sont coupés : la scène et les comptes démo ne marchent pas.",
                        "The demo tools are off: the stage and the demo accounts do not work.",
                    ),
                    manual=t(
                        "Dans .env : `APP_ENV=dev` et `DEMO_TOOLS=true`, puis redémarrez l'API.",
                        "In .env: `APP_ENV=dev` and `DEMO_TOOLS=true`, then restart the API.",
                    ),
                )
            )

    ob = slow.get("outbox") or {}
    if ob.get("pending") and pieces.get("worker", {}).get("state") != "running":
        out.append(
            check(
                "jobs",
                t("Tâches en attente", "Waiting jobs"),
                "fail",
                t(
                    f"{ob['pending']} tâche(s) attendent et le worker ne tourne pas.",
                    f"{ob['pending']} job(s) wait and the worker is not running.",
                ),
                fix("start", "Démarrer le worker", "Start the worker", "worker"),
            )
        )
    if ob.get("failed"):
        out.append(
            check(
                "jobs_failed",
                t("Tâches échouées", "Failed jobs"),
                "warn",
                t(f"{ob['failed']} tâche(s) ont échoué 5 fois.", f"{ob['failed']} job(s) failed 5 times."),
                manual=t("Lisez les journaux du worker pour la cause.", "Read the worker logs for the cause."),
            )
        )

    ai_on = env.get("AI_ENABLED", "true").lower() != "false"
    keys = [k for k in AI_KEYS if env.get(k)]
    ai = monitor._ai_errors()
    if not ai_on:
        out.append(check("ai", t("IA", "AI"), "info", t("IA coupée (AI_ENABLED=false).", "AI switched off (AI_ENABLED=false).")))
    elif not keys:
        out.append(
            check(
                "ai",
                t("IA", "AI"),
                "info",
                t("Pas de clé d'IA externe : les modèles internes répondent.", "No external AI key: the internal models answer."),
            )
        )
    elif ai.get("count"):
        out.append(
            check(
                "ai",
                t("IA externe", "External AI"),
                "warn",
                t(
                    f"Le fournisseur a renvoyé {ai['count']} erreur(s) ({ai.get('kind')}) : l'app passe au suivant puis aux modèles internes.",
                    f"The provider returned {ai['count']} error(s) ({ai.get('kind')}): the app moves to the next one, then to the internal models.",
                ),
            )
        )
    else:
        names = ", ".join(k.split("_")[0].capitalize() for k in keys)
        out.append(
            check(
                "ai",
                t("IA externe", "External AI"),
                "ok",
                t(f"Clés présentes ({names}), aucune erreur récente.", f"Keys set ({names}), no recent error."),
            )
        )

    disk = slow.get("disk_free") or 0
    mem = slow.get("mem_available") or 0
    out.append(
        check(
            "disk",
            t("Disque", "Disk"),
            "fail" if disk < 5 * GB else "ok",
            t(f"{disk / GB:.0f} Go libres.", f"{disk / GB:.0f} GB free."),
            manual=t("Videz la corbeille ou supprimez d'anciennes sauvegardes.", "Empty the trash or delete old snapshots.")
            if disk < 5 * GB
            else None,
        )
    )
    out.append(
        check(
            "ram",
            t("Mémoire", "Memory"),
            "warn" if mem < 1.2 * GB else "ok",
            t(f"{mem / GB:.1f} Go disponibles.", f"{mem / GB:.1f} GB available."),
            fix("stop", "Arrêter l'émulateur", "Stop the emulator", "emulator")
            if mem < 1.2 * GB and pieces.get("emulator", {}).get("state") == "running"
            else None,
        )
    )

    build = slow.get("build") or {}
    if pieces.get("website", {}).get("state") == "running" and build.get("e2e"):
        out.append(
            check(
                "build",
                t("Version du site", "Website build"),
                "fail",
                t(
                    "Le site tourne avec une version faite pour les tests (API :8001).",
                    "The website runs a build made for the tests (API :8001).",
                ),
                fix("restart", "Reconstruire", "Rebuild", "website"),
            )
        )

    facts = {"pieces": pieces, "migrations": mig, "db_ok": db_ok}
    for hit in helpdocs.scan_logs(monitor.manager, helpdocs.docker_running(monitor.compose)):
        e = hit["entry"]
        if helpdocs.solved(e, facts):
            continue
        f = e.get("fix")
        fx = None
        if f:
            fx = fix(f["action"], "Réparer", "Fix", f.get("arg"))
            if f["action"] == "free_port":
                fx["confirm"] = t("Arrêter le programme qui tient ce port ?", "Stop the program holding this port?")
        out.append(
            {
                "id": f"log:{e['id']}:{hit['piece']}",
                "label": t(f"{e['title']['fr']} ({hit['piece']})", f"{e['title']['en']} ({hit['piece']})"),
                "status": "warn",
                "cause": e["means"],
                "fix": fx,
                "manual": e.get("manual"),
                "line": hit["line"],
                "piece": hit["piece"],
            }
        )

    order = {"fail": 0, "warn": 1, "info": 2, "ok": 3}
    out.sort(key=lambda c: order[c["status"]])
    problems = [c for c in out if c["status"] in ("fail", "warn")]
    return {"at": time.time(), "seconds": round(time.time() - started, 1), "ok": not problems, "problems": len(problems), "checks": out}
