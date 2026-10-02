# Generators of six drawings

Six drawings in `docs/design/` are built by these scripts. The `.dc.html` file is always the source of truth
for the look; a generator is only the easy way to change it.

| Drawing | Run | Parts |
|---|---|---|
| `store-desktop.dc.html` | `make_store.py` | `st_tpl.py` (styles, template), `st_tpl2.py` (facts record, tabs, products, side cards), `st_logic.py` (data, values) |
| `profile-desktop.dc.html` | `make_profile.py` | `pf_tpl.py`, `pf_logic.py` |
| `settings-desktop.dc.html` | `make_settings.py` | `se_tpl.py` (also the ticket window), `se_logic.py`, `acct_snip.py` (account menu) |
| `saved-desktop.dc.html` | `make_saved.py` | `sv_tpl.py`, `sv_logic.py` |
| `messages-desktop.dc.html` | `make_messages.py` | `ms_tpl.py`, `ms_logic.py` (constructor), `ms_logic_body.js` (the values) |
| `start-desktop.dc.html` | `make_start.py` | `ob_tpl.py`, `ob_logic.py` (constructor), `ob_logic_body.js` (the values) |

Shared: `sync_snips.py` (the "L'enseigne et le magasin" settings block, the store's Infos "Le magasin" block,
the upload control). The store page's styles (`st_tpl.CSS`, `st_tpl2.CSS2`) are reused by the other four, so a
change there shows in all five files: run all five.

```
uv run --no-project python docs/design/generators/make_store.py
```

Each script reads the shared shell (left menu, top bar, theme, notifications) out of
`home-desktop.dc.html` by text anchors, writes the drawing, checks the logic with `node --check`
(prints `node exit 0`) and keeps the drawing's line of `VARIANTS` in `preview/serve.py`. On 2026-10-02 the
five scripts reproduce the committed files exactly.

Two helpers for the build:
- `outline.py`: a one-page outline of every drawing (block comments, labels, buttons, logic notes) in
  `outlines/` (gitignored). Read the outline first; open the full drawing only for the block being built.
- `map_check.py`: checks `docs/build-map.md` (every endpoint it names exists in the live API, every gap id
  is defined). Run from `backend/`: `uv run python ../docs/design/generators/map_check.py`.

Not here: `home`, `verify`, `claim`, `disputes`, `dispute`, `post`, `order`, `orders`, `dashboard`, `signup`,
`signin` and the landing are **edited directly** (their first generators no longer match the files and were
not kept). To change one, use a small patch script that asserts each anchor is found once and can run twice.
