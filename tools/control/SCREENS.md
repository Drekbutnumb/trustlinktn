# Adding a screen to the control panel

A screen is two files and one test file, found by the panel by itself:

- `panel/screens/<id>.py` — the backend of the screen.
- `static/screens/<id>.js` — the page of the screen (an ES module).
- `tests/test_screen_<id>.py` — its tests (unittest).
- Optional: `static/screens/<id>.css`, loaded by the module itself.

## Backend: `panel/screens/<id>.py`

```python
PREFIX = "<id>"
TAB = {"label": {"fr": "…", "en": "…"}, "order": 50}


def get(monitor, path: str, q: dict): ...


def post(monitor, path: str, body: dict): ...
```

- The panel sends every request whose path is `/api/<id>` or starts with `/api/<id>/` to this module. `q` is the
  parsed query string (`dict[str, list[str]]`), `body` the JSON body (`dict`, up to 25 MB). Return a `dict` or a `list`
  (sent as JSON), or `None` for "not handled" (404).
- Helpers to use (do not re-implement them):
  - `panel.system.run(cmd: list[str], cwd: Path | None = None, timeout: float = 60, env: dict | None = None, stdin: str | None = None) -> Result`
    with `Result.code`, `.out`, `.err`, `.seconds`, `.ok`. It runs in the project root (`panel.config.ROOT`) by default.
  - `panel.system.psql(sql) -> Result`: read-only query (`-tA` output, `|` between columns). Never write with SQL.
  - `panel.system.read_env() -> dict[str, str]`: the `.env` values. Never return or log a value: key names only.
  - `panel.journal.write(action: str, result: str, detail: str = "", ok: bool = True)`: write every action the user
    triggers.
  - `panel.appapi.call(method, path, body=None)` and `panel.appapi.as_persona(key, method, path, body=None)`: call the
    app's API (`http://127.0.0.1:8000`) anonymously or signed in as a demo persona (for example `"admin"`). They raise
    `panel.appapi.ApiError` (`.status`, `.body`).
  - `panel.config`: `ROOT`, `VAR` (the panel's runtime folder, not in git), `child_env(extra)`, `BY_KEY` (the pieces).
  - `monitor.action(piece_key, "start" | "stop" | "restart")`, `monitor.manager.reverse()` (adb reverse),
    `panel.stage.open_app(serial)`, `panel.stage.phone_serial()`.
- Data changes only through the app's API or its dev endpoints, never raw SQL.

## Page: `static/screens/<id>.js`

```js
export async function mount(root, ctx) { ... }
export async function refresh() { ... }
```

`mount` is called once, the first time the tab opens, with an empty `root` element; `refresh` (optional) each time
the tab opens again or the language changes. `ctx` gives:

- `ctx.el(tag, attrs, ...children)`: build an element. `attrs`: `class`, `text`, `on<event>` (a function), any other
  attribute. Never use `innerHTML`.
- `ctx.api(path, body?)`: GET without `body`, POST with it (the panel header is added). Returns the parsed JSON.
- `ctx.act(promise, okText?)`: awaits it, shows a message, handles errors; returns the result.
- `ctx.toast(text, bad?)`, `ctx.confirmBox(text) -> bool`, `ctx.typedConfirm(text, word) -> bool`.
- `ctx.t(fr, en)`: the text in the current language; `ctx.pick({fr, en})`; `ctx.lang()`.
- `ctx.copyText(text)`, `ctx.richText(text)` (turns `` `code` `` into click-to-copy), `ctx.openLogs(piece)`,
  `ctx.runAction({type, arg})` (the same actions as the recipes: `start`, `restart`, `migrate`, `install_backend`…).

## Look and words

- Reuse the classes of `static/app.css`: `bar`, `primary`, `secondary`, `small`, `ghost`, `big`, `hint`, `label`,
  `chip`, `mono`, `sub-title`, `verdict good|bad`, `checks` + `check ok|warn|fail|info` (with `.st`, `.body`, `.acts`),
  `journal` (tables), `copy` (on `code`), `switch`, `subtabs`, `recipe` (on `details`), `tag`. A screen's own CSS uses
  only the colour tokens (`var(--line)`, `var(--panel)`, `var(--red)`…), never a hard-coded colour.
- Every word in French and English (`ctx.t`): French first, polite "vous", short plain words. Facts only, never labels
  about people.

## Rules

- No comments in code. Python standard library only; no CDN, no download, no new package.
- Every action that deletes, resets, restores or downgrades: say what is lost, take a snapshot first
  (`panel.dataops.take_named(label)`), then a typed confirmation, checked again on the server.
- Never print secrets, never put `.env` values in a response, a log or the journal.
- Tests: `tests/test_screen_<id>.py`, start with
  `os.environ.setdefault("TRUSTLINK_PANEL_VAR", tempfile.mkdtemp(prefix="panel-<id>-"))` before importing `panel`,
  never change real data (replace `panel.system.run` / `panel.appapi` with fakes).
- Checks before handing over (run in `tools/control`): `/home/who/code/trustlinktn/backend/.venv/bin/ruff check .`,
  `/home/who/code/trustlinktn/backend/.venv/bin/ruff format --check .`, `node --check static/screens/<id>.js`,
  `python3 -m unittest tests.test_screen_<id>`.
- Demo-day freeze: every action that changes code, packages, the database schema, the data (restore, seed, write a
  file of the project) or the branch starts with `res = panel.safety.refuse_if_frozen("<action name>")` and returns
  `res` when it is not `None`. Reading is always allowed.
