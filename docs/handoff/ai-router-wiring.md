The router and its metrics are built. The 12 new tests pass (exit 0), and ruff check and format are clean. Log: `C:/Users/asus/AppData/Local/Temp/claude/E--trustlinktn/bcc47f9b-409c-43c1-b434-2774e891d060/scratchpad/logs/ai-router.log`. Nothing is wired into call sites yet, and nothing was committed.

**Files**
- `E:\trustlinktn\backend\app\services\ai\router.py` (new)
- `E:\trustlinktn\backend\app\services\ai\metrics.py` (new)
- `E:\trustlinktn\backend\tests\db\test_ai_router.py` (new)
- `E:\trustlinktn\backend\app\services\ai\settings.py`: a new labelled block at the end ("ai-router") with `ai_task_risk` and `ai_teacher_sample_rate` 0.2.

**One change from the task: 3 settings reused, not added.** a2's block already has the same settings under other names, so I did not add `ai_local_min_agreement`, `ai_local_min_confidence` or `ai_silver_weight`. Two keys for one idea would drift apart. The medium-risk rule reads:
- `ai_teacher_trust_confidence` (0.9)
- `ai_teacher_trust_agreement` (0.9)
- `ai_teacher_trust_min_items` (20)
- `ai_teacher_window_days` (14)

Silver weight is `ai_silver_label_weight` (0.5). A task missing from `ai_task_risk`, or with a bad value, counts as high risk.

**router.py public API**
- **`run_task(...)`**: `run_task(session, task, *, local, teacher=None, target_type=None, target_id=None, model=None, text=None, sample=None) -> RoutedResult`
  - Low: the local answer is used. The teacher only runs on a sample. No local answer → teacher → rules.
  - Medium: the local answer is used only if it passes the thresholds above. Otherwise the teacher is asked; if the teacher is unavailable, the local answer is used, else rules.
  - High: the teacher's answer or `None`. The local model still runs and is logged.
  - A callable that raises counts as "no answer"; `run_task` never raises.
  - `sample` forces (`True`) or skips (`False`) the teacher check on low-risk tasks.
- **`RoutedResult`** has `task, risk, engine (local|teacher|rules), answer, local, teacher, agreed, reason, teacher_called, sampled`. It also has `.label`, `.confidence`, `.as_dict()`, and `.source`, which maps to internal/external/rules (the `engine` value the current API responses use).
- **`TeacherResult`** fields: `label, data, confidence, model, provider, latency_ms, prediction_id`. `TeacherResult.from_provider(provider_result, label, confidence=None, data=None)` builds one from a provider answer.
- **`given(value)`** wraps an answer you already have as a callable.
- **`record_comparison(session, task, *, local, teacher, model=None, text=None, target_type=None, target_id=None) -> bool | None`**: for a teacher check done later, e.g. in a background job.
- **Smaller helpers:** `task_risk`, `risk_map`, `task_agreement` (cached 120 s), `local_trusted`, `reset()` for tests.

**What `run_task` records (the caller commits)**
- `ai_predictions`: one row for the local answer and one for the teacher's, unless the callable already logged it (`prediction_id` set). The internal models and `provider.complete()` log by default, so they are not logged twice.
- `ai_feedback` `teacher_label`: whenever the teacher gives a label. Detail: `{task, label, local_label, agree, provider, teacher_model, local_model, local_confidence}`.
  - With `model` and `text`, and a label that model knows, the row also gets `model` and `text`. It then has the same shape as a2's `teacher.record()`, so a2's training uses it as a silver label and a2's agreement and gold-accuracy numbers count it.
- `ai_feedback` `ai_route`: one row per call, recording who answered and why.

**metrics.py public API** (all return dataclasses with `as_dict()`, ready for JSON)
- **`overview(session, days=14) -> RouterOverview`**: `{days, since, settings, totals, tasks, daily}`.
- **`task_metrics(session, days=14, task=None) -> list[TaskMetrics]`**: per task, calls, local / teacher / rules counts, share handled locally, external calls made and saved, agreement with the teacher, and whether a medium task is trusted now. Tasks from the settings show even with zero calls, ordered low → medium → high.
- **`daily(session, days=14, task=None) -> list[DayPoint]`**: one point per Tunisian day, oldest first, zeros filled.
- **Per-model accuracy on moderator decisions** is not repeated here. It is already in a2's `dashboard.models()`, and the router's silver rows feed it.

**How the integration agent should wire it**
1. **Dashboard:** add `GET /ai/admin/router?days=14` (staff) in `app/api/v1/ai_dashboard.py`, returning `metrics.overview(...).as_dict()` with Pydantic models that match it.
2. **`helpers.py` claim helper** (about lines 393–411), task `claim_type_prefill` (low):
   - Keep computing `pred` first (it feeds `type_hint`), then call `prompts.ask("claim_helper")`.
   - Then: `run_task(session, "claim_type_prefill", local=given(pred), teacher=given(TeacherResult.from_provider(result, data.get("type_code") if it is in types else None)) if data else None, model="claim_type", text=story, sample=True)`.
   - Build `suggestion` from `routed.answer`; `engine = routed.source`.
3. **`assistant.py`** (about lines 404–426), task `help_answer` (low):
   - `local` = `_intent(...)`, returning `None` below `ai_assistant_intent_threshold` so the router falls to the teacher.
   - `teacher` = a wrapper around `_external(...)` returning `TeacherResult(label=<first source topic id>, data=(answer, action_ids, sources), prediction_id=<provider row id>)`. `_external` must expose the provider's prediction id, or the answer is logged twice.
   - Pass `model="help_intent", text=message, target_type="assistant_message", target_id=answer_id, sample=False` (see risk 1).
   - `meta["engine"] = routed.source`.
4. **`checks.py _type_confident`** (about lines 402–440), task `claim_type_record` (medium): `local=lambda: internal.classify_claim_type(..., target_type="claim", target_id=claim.id)`, `model="claim_type"`, `text=<title+opening+events>`. Use `teacher=None` until a classify prompt exists; behaviour stays the same but is logged and counted.
5. **`community_ai.py _accusation_flag`** (about lines 67–90), task `accusation_flag` (medium):
   - `local=lambda: internal.detect_accusation(session, text, target_type=..., target_id=...)`, `model="accusation"`, `text=text`.
   - Flag when `routed.label != "neutral"` and (`routed.engine == "teacher"` or `routed.confidence >= ai_accusation_flag_threshold`).
   - The teacher needs a prompt (see risk 2).
6. **`fasttrack.py`**, task `fast_track` (high): `local` = a `Prediction` built from the deterministic checks' confidence (`model="checks@vN"`); `teacher` = the evidence-reading result. `routed.answer is None` means no fast-track; the claim stays in the normal moderator queue.
7. **Other low-risk tasks** (`community_suggest`, `similar_question`, `label_hint`, `derja_normalize`, `queue_priority`, `feed_personalize`): wrap with `teacher=None`. For per-item hot paths (feed, Derja normalization), wrap once per request, not per item.
8. **Two rules for every call site:**
   - Don't also call `internal.record_teacher` for an answer that went through `run_task` with `model`: it would store the silver label twice.
   - Keep `log=True` in the internal-model callables (a2's gold accuracy reads those rows); the router won't log them again.

**Risks and decisions for the user**
1. **Latency:** on a low-risk task, a sampled teacher check is awaited inside the request. With the default 0.2 rate, about 1 in 5 calls waits up to 20–30 s. Pass `sample=False` on interactive paths (assistant, typing hints). Sampling can move to an outbox job later that calls `record_comparison`.
2. **Missing prompts:** there is no teacher prompt yet for claim type, accusation or help intent. Someone (ai-vision or integration) needs to add a versioned prompt, e.g. `classify_text`, returning `{claim_type, accusation, intent}`. Until then, `accusation_flag` and `claim_type_record` run on the local model only.
3. **Rule conflict on low-risk tasks:** addition 2 says "the teacher's answer is used when it answered", but addition 5 says "the local model acts always". The router follows addition 5: on low-risk tasks the local answer is shown even when the teacher was sampled. This is for the user to confirm.
4. **Fast-track without a provider:** addition 5 makes fast-track need the teacher. With no Gemini or other provider key in the demo, no claim is ever fast-tracked. This is for the user to decide before wiring step 6.