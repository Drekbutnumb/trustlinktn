import json
import re
import threading
import time
from pathlib import Path

from panel import changes, checks, helpdocs, journal, safety, system
from panel.config import BREAKS, BY_KEY, DOCKER, PIECES, PRESETS, ROOT, START_ORDER, VAR, child_env
from panel.procs import Manager, PortBusyError, docker_action, log_path

AI_ERROR = re.compile(r"(gemini|groq|openrouter)[^\n]{0,200}?\b(503|429|500|timeout|timed out|unavailable|rate limit)", re.IGNORECASE)
KEY_IN_URL = re.compile(r"(key|token|api_key)=[^&\s\"']+", re.IGNORECASE)
BUILDING = ("Creating an optimized production build", "next build", "Compiling", "Collecting page data", "Generating static pages")


class Settings:
    def __init__(self, path: Path | None = None):
        self.path = path or VAR / "settings.json"
        self.data = {"website_mode": "prod", "api_reload": False, "expo_offline": False}
        if self.path.exists():
            try:
                self.data.update(json.loads(self.path.read_text(encoding="utf-8")))
            except (OSError, json.JSONDecodeError):
                pass

    def save(self) -> None:
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(json.dumps(self.data, indent=1), encoding="utf-8")


class Monitor:
    def __init__(self):
        self.settings = Settings()
        self.manager = Manager(self.settings.data)
        self.lock = threading.Lock()
        self.compose: dict[str, dict] = {}
        self.stats: dict[str, dict] = {}
        self.slow: dict = {}
        self.fast: dict = {}
        self.awake = False
        self.progress: dict = {"running": False, "steps": [], "title": None, "ok": None}
        self.stop_event = threading.Event()
        self.health_first_ok: dict[str, float] = {}
        self.health_checked: dict[str, float] = {}
        from panel.guard import Guard

        self.guard = Guard(self)

    def start(self) -> None:
        for target, every in (
            (self._docker_loop, 3),
            (self._stats_loop, 10),
            (self._slow_loop, 15),
            (self._fast_loop, 2),
            (self.guard.tick, 5),
        ):
            threading.Thread(target=self._loop, args=(target, every), daemon=True).start()

    def _loop(self, fn, every: float) -> None:
        while not self.stop_event.is_set():
            try:
                fn()
            except Exception as e:  # noqa: BLE001
                journal.write(f"monitor {fn.__name__}", "error", repr(e), ok=False)
            self.stop_event.wait(every)

    def _docker_loop(self) -> None:
        self.awake = system.docker_awake()
        self.compose = system.compose_ps() if self.awake else {}

    def _stats_loop(self) -> None:
        if self.awake and any(r.get("State") == "running" for r in self.compose.values()):
            self.stats = system.docker_stats()
        else:
            self.stats = {}

    def refresh(self) -> None:
        self._docker_loop()
        self._fast_loop()

    def _fast_loop(self) -> None:
        out = {}
        for p in PIECES:
            out[p.key] = self._piece(p) if p.kind == "proc" else self._docker_piece(p)
        self.fast = out

    def _docker_piece(self, p) -> dict:
        row = self.compose.get(p.service)
        base = {"key": p.key, "kind": "docker", "port": p.port, "wanted": False}
        if not self.awake:
            return {**base, "state": "stopped", "reason": "docker_asleep"}
        if not row:
            return {**base, "state": "stopped"}
        st, health = row.get("State"), row.get("Health")
        if st == "running":
            state = {"healthy": "running", "starting": "starting", "unhealthy": "error"}.get(health or "", "running")
        elif st in ("restarting",):
            state = "starting"
        else:
            state = "error" if row.get("ExitCode") not in (0, 137, 143, None) else "stopped"
        stat = self.stats.get(row.get("Name"), {})
        mem = stat.get("MemUsage", "").split("/")[0].strip() or None
        return {
            **base,
            "state": state,
            "reason": "unhealthy" if state == "error" and st == "running" else ("exit" if state == "error" else None),
            "exit": row.get("ExitCode"),
            "status": row.get("Status"),
            "cpu": stat.get("CPUPerc"),
            "ram": mem,
            "uptime": row.get("Status"),
            "wanted": st == "running",
        }

    def _piece(self, p) -> dict:
        m = self.manager
        rec = m.record(p.key)
        pid = m.alive(p.key)
        base = {"key": p.key, "kind": "proc", "port": p.port, "pid": pid, "wanted": bool(rec.get("wanted"))}
        if not pid:
            self.health_first_ok.pop(p.key, None)
            if p.port and system.port_open(p.port):
                return {**base, "state": "external", "owner": system.port_owner(p.port)}
            if rec.get("wanted"):
                exit_code = rec.get("exit")
                if exit_code is None:
                    return {**base, "state": "error", "reason": "unknown"}
                if exit_code not in (0, -15, 143):
                    return {**base, "state": "error", "reason": "exit", "exit": exit_code}
            return {**base, "state": "stopped", "exit": rec.get("exit")}
        cpu, rss = m.usage(p.key)
        started = rec.get("started", time.time())
        info = {
            **base,
            "cpu": f"{cpu:.0f}%" if cpu is not None else None,
            "ram": _mb(rss),
            "uptime_s": int(time.time() - started),
            "started": started,
        }
        if p.key == "emulator":
            booted = system.run(["adb", "-s", "emulator-5554", "shell", "getprop", "sys.boot_completed"], timeout=4).out.strip() == "1"
            if booted:
                return {**info, "state": "running", "reversed": m.reversed_at > started}
            return {**info, "state": "starting" if time.time() - started < p.grace else "error", "reason": "no_answer"}
        healthy = True
        if p.health:
            last = self.health_checked.get(p.key, 0)
            if self.fast.get(p.key, {}).get("state") == "running" and time.time() - last < 30 and system.port_open(p.port):
                healthy = True
            else:
                code = system.http_status(p.health, timeout=1.5)
                healthy = code is not None and code < 500
                info["http"] = code
                if healthy:
                    self.health_checked[p.key] = time.time()
        if healthy:
            self.health_first_ok.setdefault(p.key, time.time())
            return {**info, "state": "running"}
        if p.key == "website" and self._building():
            return {**info, "state": "building"}
        if time.time() - started < p.grace:
            return {**info, "state": "starting"}
        return {**info, "state": "error", "reason": "no_answer"}

    def _building(self) -> bool:
        text = self.manager.log_text("website", since_restart=True, max_bytes=60_000)
        return any(b in text for b in BUILDING) and "Ready in" not in text and "started server" not in text.lower()

    def _slow_loop(self) -> None:
        slow = {}
        mem = system.meminfo()
        slow["mem_available"] = mem.get("MemAvailable")
        slow["mem_total"] = mem.get("MemTotal")
        slow["disk_free"] = system.disk_free()
        slow["battery"] = system.battery()
        slow["on_power"] = _on_power()
        slow["branch"] = system.git_branch()
        slow["dirty"] = system.git_dirty()
        slow["build"] = system.website_build_state()
        slow["snapshot"] = _snapshot_state()
        slow["ai_errors"] = self._ai_errors()
        self.manager.mark_sizes()
        slow["known"] = helpdocs.scan_logs(self.manager, set())
        heads = system.migration_heads()
        slow["migrations"] = {"heads": heads, "current": None, "behind": 0, "known": False}
        pg = self.compose.get("postgres", {})
        if self.awake and pg.get("State") == "running" and pg.get("Health") in ("healthy", None):
            r = system.psql("SELECT version_num FROM alembic_version")
            if r.ok:
                current = r.out.strip().splitlines()[0] if r.out.strip() else None
                behind = 0 if current in heads else system.migration_count_after(current or "")
                slow["migrations"] = {"heads": heads, "current": current, "behind": behind, "known": True}
            r = system.psql(
                "SELECT count(*) FILTER (WHERE dispatched_at IS NULL AND (last_error IS NULL OR attempts < 5) "
                ""
                "AND (payload->>'run_after' IS NULL OR (payload->>'run_after')::timestamptz <= now())), "
                "count(*) FILTER (WHERE dispatched_at IS NULL AND last_error IS NOT NULL AND attempts >= 5) FROM outbox"
            )
            if r.ok and "|" in r.out:
                a, b = r.out.strip().split("|")[:2]
                slow["outbox"] = {"pending": int(a), "failed": int(b)}
        self.slow = slow
        self._maybe_good(slow)

    def _maybe_good(self, slow: dict) -> None:
        mig = slow.get("migrations") or {}
        running = all(self.fast.get(k, {}).get("state") == "running" for k in ("postgres", "redis", "storage", "api", "worker"))
        facts = {**slow, "pieces": self.fast, "docker_awake": self.awake, "website_mode": self.settings.data.get("website_mode")}
        bad = [w for w in checks.warnings(facts) if w["level"] in ("error", "warn") and w["id"] != "outbox_failed"]
        if running and mig.get("known") and not mig.get("behind") and not bad:
            changes.record()

    def _ai_errors(self) -> dict:
        count, last, piece = 0, None, None
        for key in ("api", "worker"):
            text = self.manager.log_text(key, since_restart=True, max_bytes=200_000)
            for m in AI_ERROR.finditer(text):
                count += 1
                last = m.group(2)
                piece = key
        return {"count": count, "kind": last, "piece": piece}

    def snapshot(self) -> dict:
        facts = {**self.slow, "pieces": self.fast, "docker_awake": self.awake, "website_mode": self.settings.data.get("website_mode")}
        return {
            "root": str(ROOT),
            "pieces": [
                {
                    **self.fast.get(p.key, {"key": p.key, "state": "stopped"}),
                    "name": p.name,
                    "about": p.about,
                    "needs": list(p.needs),
                    "breaks": BREAKS.get(p.key),
                }
                for p in PIECES
            ],
            "warnings": checks.warnings(facts),
            "system": {k: v for k, v in self.slow.items() if k not in ("ai_errors",)},
            "docker_awake": self.awake,
            "progress": self.progress,
            "presets": PRESETS,
            "settings": self.settings.data,
            "time": time.time(),
        }

    def action(self, key: str, action: str) -> dict:
        p = BY_KEY[key]
        if p.kind == "docker":
            r = docker_action(key, action)
            self.refresh()
            return {"ok": r.ok, "error": (r.err or r.out)[-400:] if not r.ok else None}
        try:
            if action == "start":
                res = self.manager.start(key)
            elif action == "stop":
                res = self.manager.stop(key)
            else:
                res = self.manager.restart(key)
        except PortBusyError as e:
            return {"ok": False, "error": "port_busy", "port": e.port, "owner": e.owner}
        self._fast_loop()
        return res

    def run_preset(self, preset: str) -> dict:
        if self.progress.get("running"):
            return {"ok": False, "error": "busy"}
        wanted = PRESETS[preset]["pieces"]
        threading.Thread(target=self._sequence, args=(preset, wanted), daemon=True).start()
        return {"ok": True}

    def _step(self, label: dict, state: str = "running", detail: str = "") -> dict:
        step = {"label": label, "state": state, "detail": detail}
        self.progress["steps"].append(step)
        return step

    def _sequence(self, preset: str, wanted: list[str]) -> None:
        self.progress = {"running": True, "steps": [], "title": PRESETS[preset]["name"], "ok": None, "started": time.time()}
        journal.write(f"run preset {preset}", "begin")
        ok = True
        try:
            if any(BY_KEY[k].kind == "docker" for k in wanted):
                step = self._step({"fr": "Services (Postgres, Redis, stockage)", "en": "Services (Postgres, Redis, storage)"})
                r = system.run([str(ROOT / "scripts" / "services.sh"), "start"], timeout=180)
                self.refresh()
                if not r.ok or any(self.fast.get(p.key, {}).get("state") != "running" for p in DOCKER):
                    time.sleep(3)
                    self.refresh()
                step["state"] = "done" if all(self.fast.get(p.key, {}).get("state") == "running" for p in DOCKER) else "failed"
                step["detail"] = (r.out + r.err)[-600:]
                journal.write("services start", step["state"], step["detail"], ok=step["state"] == "done")
                if step["state"] == "failed":
                    ok = False
                    return
            if "api" in wanted and safety.frozen():
                self._step({"fr": "Migrations : gel actif, pas de mise à jour", "en": "Migrations: freeze on, no upgrade"}, "done")
            elif "api" in wanted:
                step = self._step({"fr": "Migrations de la base", "en": "Database migrations"})
                res = self.migrate()
                step["state"] = "done" if res["ok"] else "failed"
                step["detail"] = res.get("detail", "")
                if not res["ok"]:
                    ok = False
                    return
            for key in [k for k in START_ORDER if k in wanted and BY_KEY[k].kind == "proc"]:
                step = self._step(BY_KEY[key].name)
                res = self.action(key, "start")
                if not res.get("ok"):
                    step["state"] = "failed"
                    step["detail"] = res.get("error") or ""
                    ok = False
                    if key == "api":
                        return
                    continue
                if key == "api" and not self._wait_running("api", 90):
                    step["state"] = "failed"
                    step["detail"] = "no_answer"
                    ok = False
                    return
                step["state"] = "done"
        finally:
            self.progress["running"] = False
            self.progress["ok"] = ok
            self.progress["ended"] = time.time()
            journal.write(f"run preset {preset}", "ok" if ok else "failed", ok=ok)

    def _wait_running(self, key: str, seconds: float) -> bool:
        deadline = time.time() + seconds
        while time.time() < deadline:
            self.fast[key] = self._piece(BY_KEY[key])
            if self.fast[key]["state"] == "running":
                return True
            if self.fast[key]["state"] in ("error", "stopped"):
                return False
            time.sleep(1)
        return False

    def stop_all(self) -> dict:
        if self.progress.get("running"):
            return {"ok": False, "error": "busy"}
        threading.Thread(target=self._stop_sequence, daemon=True).start()
        return {"ok": True}

    def _stop_sequence(self) -> None:
        self.progress = {
            "running": True,
            "steps": [],
            "title": {"fr": "Tout arrêter", "en": "Stop everything"},
            "ok": None,
            "started": time.time(),
        }
        try:
            for key in reversed(START_ORDER):
                if BY_KEY[key].kind == "proc" and self.manager.alive(key):
                    step = self._step(BY_KEY[key].name)
                    self.manager.stop(key)
                    step["state"] = "done"
            if self.awake:
                step = self._step({"fr": "Services", "en": "Services"})
                r = system.run([str(ROOT / "scripts" / "services.sh"), "stop"], timeout=120)
                step["state"] = "done" if r.ok else "failed"
                journal.write("services stop", step["state"], (r.out + r.err)[-600:], ok=r.ok)
        finally:
            self.progress["running"] = False
            self.progress["ok"] = True
            self.refresh()

    def migrate(self) -> dict:
        heads = system.migration_heads()
        r = system.psql("SELECT version_num FROM alembic_version")
        current = r.out.strip().splitlines()[0] if r.ok and r.out.strip() else None
        if current in heads:
            return {"ok": True, "detail": f"up to date ({current})"}
        res = system.run(
            ["uv", "run", "alembic", "upgrade", "head"], cwd=ROOT / "backend", timeout=600, env=child_env({"POSTGRES_DB": system.db_name()})
        )
        journal.write("alembic upgrade head", "ok" if res.ok else f"exit {res.code}", (res.out + res.err)[-1500:], ok=res.ok)
        self._slow_loop()
        return {"ok": res.ok, "detail": (res.out + res.err)[-800:]}

    def fix(self, action: str, arg: str | None) -> dict:
        if action == "start_services":
            r = system.run([str(ROOT / "scripts" / "services.sh"), "start"], timeout=180)
            journal.write("services start", "ok" if r.ok else f"exit {r.code}", (r.out + r.err)[-600:], ok=r.ok)
            self.refresh()
            return {"ok": r.ok, "detail": (r.out + r.err)[-600:]}
        if action in ("start", "stop", "restart") and arg in BY_KEY:
            return self.action(arg, action)
        if action == "free_port" and arg:
            res = self.manager.kill_foreign(int(arg))
            self._fast_loop()
            return res
        if action == "migrate":
            return safety.refuse_if_frozen("migrate") or self.migrate()
        if action == "snapshot":
            r = system.run([str(ROOT / "scripts" / "demo.sh"), "snapshot"], timeout=300)
            journal.write("demo snapshot", "ok" if r.ok else f"exit {r.code}", (r.out + r.err)[-600:], ok=r.ok)
            self._slow_loop()
            return {"ok": r.ok, "detail": (r.out + r.err)[-600:]}
        if action == "reverse":
            return self.manager.reverse()
        return {"ok": False, "error": "unknown_fix"}

    def logs(self, key: str, since_restart: bool) -> str:
        from panel.procs import docker_logs

        if BY_KEY[key].kind == "docker":
            return clean(docker_logs(key)) if self.awake else ""
        return clean(self.manager.log_text(key, since_restart=since_restart))

    def log_tail(self, key: str, offset: int) -> dict:
        if BY_KEY[key].kind == "docker":
            return {"text": self.logs(key, True), "offset": -1, "replace": True}
        if offset < 0:
            text = self.manager.log_text(key, since_restart=True)
            size = log_path(key).stat().st_size if log_path(key).exists() else 0
            return {"text": clean(text), "offset": size, "replace": True}
        text, new = self.manager.log_since(key, offset)
        return {"text": clean(text), "offset": new, "replace": False}


ANSI = re.compile(r"\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b[()][A-Z0-9]|\r(?!\n)")


def clean(text: str) -> str:
    return KEY_IN_URL.sub(lambda m: m.group(1) + "=***", ANSI.sub("", text))


def _mb(n: int | None) -> str | None:
    return f"{n / 1048576:.0f} MB" if n else None


def _on_power() -> bool:
    for p in Path("/sys/class/power_supply").glob("A*"):
        try:
            if (p / "online").read_text().strip() == "1":
                return True
        except OSError:
            continue
    return False


def _snapshot_state() -> dict:
    dump = ROOT / "data" / "demo-snapshot.dump"
    if not dump.exists():
        return {"exists": False}
    age = time.time() - dump.stat().st_mtime
    seeded = _last_seed()
    return {"exists": True, "age_hours": int(age // 3600), "older_than_seed": bool(seeded and seeded > dump.stat().st_mtime)}


def _last_seed() -> float | None:
    for entry in journal.tail(500):
        if entry.get("action", "").startswith("demo seed") and entry.get("ok"):
            try:
                from datetime import datetime

                return datetime.fromisoformat(entry["at"]).timestamp()
            except (KeyError, ValueError):
                return None
    return None
