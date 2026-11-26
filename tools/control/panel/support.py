import threading

from panel import changes, dataops, demo, diagnose, guard, helpdocs, journal, report, safety, screens, stage
from panel.config import BY_KEY

_last: dict = {"diagnosis": None}
_lock = threading.Lock()


def get(monitor, path: str, q: dict) -> dict | list | None:
    if path == "/api/safety":
        st = safety.state()
        return {
            "freeze": st["freeze"],
            "freeze_since": st["freeze_since"],
            "locked": safety.locked(),
            "offline": guard.offline_state().get("on", False),
            "alerts": monitor.settings.data.get("alerts", True),
        }
    if path == "/api/screens":
        return screens.tabs()
    res = screens.get(monitor, path, q)
    if res is not None:
        return res
    if path == "/api/diagnose/last":
        return _last["diagnosis"] or {}
    if path == "/api/changes":
        mode = q.get("mode", ["last"])[0]
        ref = changes.reference(mode)
        if ref is None:
            return {"none": True, "items": []}
        return changes.compare(ref, changes.current())
    if path == "/api/help/errors":
        return [helpdocs.public(e) for e in helpdocs.errors()]
    if path == "/api/help/matches":
        return helpdocs.scan_logs(monitor.manager, helpdocs.docker_running(monitor.compose))
    if path == "/api/help/recipes":
        return helpdocs.recipes()
    if path == "/api/help/search":
        return helpdocs.search(q.get("q", [""])[0])
    if path == "/api/help/doc":
        return helpdocs.doc_text(q.get("path", [""])[0]) or {"error": "not_found"}
    if path == "/api/help/commands":
        return helpdocs.commands(monitor.manager)
    if path == "/api/snapshots":
        return dataops.list_named()
    if path == "/api/demo/script":
        return demo.script()
    if path == "/api/demo/open":
        return {"url": demo.open_url(q.get("key", [""])[0], q.get("page", [None])[0])}
    if path == "/api/demo/scenes":
        return demo.scenes()
    if path == "/api/demo/claims":
        return demo.waiting_claims()
    if path == "/api/demo/story-options":
        return {"stores": demo.store_links(), "photos": demo.photos(), "personas": stage.personas()}
    if path == "/api/demo/wall":
        return demo.wall(float(q.get("since", ["0"])[0] or 0))
    if path == "/api/demo/qr":
        url = demo.phone_url()
        return {"url": url, "svg": demo.qr_svg(url)}
    if path == "/api/demo/planb":
        return demo.plan_b()
    if path == "/api/demo/rehearsal":
        return demo.last_rehearsal()
    return None


def post(monitor, path: str, body: dict) -> dict | None:
    if path == "/api/safety/unlock":
        return safety.unlock(body.get("pin"))
    if path == "/api/safety/lock":
        return safety.lock_now()
    if path == "/api/safety/pin":
        return safety.set_pin(body.get("pin"), body.get("old"))
    if path == "/api/safety/pin/clear":
        return safety.clear_pin(body.get("pin"))
    if path == "/api/offline":
        return guard.set_offline(monitor, bool(body.get("on")))
    if path == "/api/everything-off":
        return guard.everything_off(monitor)
    if path == "/api/safety/freeze":
        return safety.set_freeze(bool(body.get("on")))
    res = screens.post(monitor, path, body)
    if res is not None:
        return res
    if path == "/api/diagnose":
        if not _lock.acquire(blocking=False):
            return {"ok": False, "error": "busy"}
        try:
            result = diagnose.run(monitor)
            _last["diagnosis"] = result
            journal.write("diagnose", f"{result['problems']} problem(s)", ok=result["ok"])
            if result["ok"]:
                changes.record()
            return result
        finally:
            _lock.release()
    if path == "/api/changes/record":
        state = changes.record(force=True)
        return {"ok": state is not None}
    if path == "/api/changes/undo":
        action = body.get("action")
        if action == "stash":
            res = safety.refuse_if_frozen("git stash")
            if res:
                return res
            files = [f for f in body.get("files") or [] if isinstance(f, str)]
            return changes.stash(files)
        if action == "setting":
            ref = changes.reference(str(body.get("mode") or "last"))
            if not ref:
                return {"ok": False, "error": "no_reference"}
            return changes.undo_setting(str(body.get("arg")), ref)
        return {"ok": False, "error": "unknown"}
    if path == "/api/help/seen":
        piece = str(body.get("piece") or "")
        if piece in BY_KEY:
            monitor.manager.mark_seen(piece)
            monitor._slow_loop()
            return {"ok": True}
        return {"ok": False, "error": "piece"}
    if path == "/api/demo/progress":
        return demo.set_progress(str(body.get("id", ""))[:120], bool(body.get("done")))
    if path == "/api/demo/notes":
        return demo.save_notes(str(body.get("text", "")))
    if path == "/api/demo/scene/save":
        return demo.take_scene(str(body.get("name", "")), str(body.get("note", "")))
    if path == "/api/demo/scene/jump":
        res = demo.jump(str(body.get("id", "")), str(body.get("confirm", "")))
        if res.get("ok") and monitor.manager.alive("api"):
            monitor.action("api", "restart")
        return res
    if path == "/api/demo/scene/delete":
        return demo.delete_scene(str(body.get("id", "")))
    if path == "/api/demo/skip":
        return demo.skip_wait(str(body.get("id", "")), str(body.get("when", "")))
    if path == "/api/demo/story":
        return demo.new_claim(
            str(body.get("buyer", "")),
            str(body.get("target", "")),
            str(body.get("title", "")),
            str(body.get("text", "")),
            str(body.get("photo", "")),
        )
    if path == "/api/demo/rehearsal":
        return demo.run_rehearsal()
    if path == "/api/report":
        return report.write(monitor.snapshot(), _last["diagnosis"])
    return None


def fix(monitor, action: str, arg, body: dict) -> dict | None:
    if action == "expo_clear":
        monitor.settings.data["expo_clear_once"] = True
        return monitor.action("expo", "restart")
    if action in ("install_backend", "install_frontend", "install_mobile"):
        return safety.refuse_if_frozen(action) or dataops.install(action)
    if action == "report":
        return report.write(monitor.snapshot(), _last["diagnosis"])
    if action == "snapshot":
        return dataops.demo_snapshot()
    if action == "restore":
        res = dataops.restore(str(body.get("confirm") or ""))
        if res.get("ok") and monitor.manager.alive("api"):
            monitor.action("api", "restart")
        return res
    if action == "seed":
        return safety.refuse_if_frozen("seed") or dataops.seed(str(body.get("confirm") or ""))
    if action == "stop_all":
        return monitor.stop_all()
    if action == "preset" and arg:
        return monitor.run_preset(str(arg))
    return None
