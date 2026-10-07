/**
 * Moderation › IA: the staff routes of the AI (backend app/api/v1/ai_dashboard.py and ai.py,
 * docs/design/openapi.json `/ai/admin/*`). Moderators and admins read everything; retraining a
 * model and activating a version are for admins (403 otherwise). Through the typed client only.
 */
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

type S = components["schemas"];

export type AiOverview = S["AiOverviewOut"];
export type AiProviders = S["AiProvidersSummaryOut"];
export type AiModel = S["AiModelOut"];
export type AiVersion = S["AiModelVersionOut"];
export type AiMetrics = S["AiModelMetricsOut"];
export type AiRetrain = S["AiRetrainOut"];
export type AiTryIn = S["AiTryIn"];
export type AiTry = S["AiTryOut"];
export type AiPrediction = S["AiPredictionOut"];
export type AiExample = S["AiExampleOut"];
export type AiPredictionLog = S["AiPredictionLogOut"];
export type AiTerm = S["AiGlossaryTermOut"];
export type AiTermIn = S["AiGlossaryTermIn"];
export type AiRouter = S["AiRouterOverviewOut"];
export type AiRouterTask = S["AiRouterTaskOut"];
export type WatcherAlert = S["WatcherAlertOut"];
export type WatcherRun = S["WatcherRunOut"];
export type Briefing = S["BriefingOut"];

export interface Page<T> {
  items: T[];
  next_cursor?: string | null;
}

/** `GET /ai/admin/overview`: providers, models, 24 h predictions, fast-track, glossary, feedback. */
export function getOverview(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/ai/admin/overview", { signal }));
}

/** The languages the AI provider can write the briefing in (the API's enum). */
const BRIEFING_LANGUAGES = ["fr", "ar", "en"] as const;
type BriefingLanguage = (typeof BRIEFING_LANGUAGES)[number];

/**
 * `GET /ai/admin/briefing?language=`: what needs attention now (AI provider when available, written
 * in the reader's language, else rules; the facts also come as codes in `items`).
 */
export function getBriefing(locale: string, signal?: AbortSignal) {
  const language = (BRIEFING_LANGUAGES as readonly string[]).includes(locale)
    ? (locale as BriefingLanguage)
    : undefined;
  return unwrap(api.GET("/api/v1/ai/admin/briefing", { params: { query: { language } }, signal }));
}

/** `GET /ai/admin/router?days=`: who answered each task (local model, external AI, rules). */
export function getRouter(days: number, signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/ai/admin/router", { params: { query: { days } }, signal }));
}

export interface PredictionFilters {
  task?: string | null;
  source?: "internal" | "external" | "rules" | null;
  target_type?: string | null;
  target_id?: string | null;
}

/** `GET /ai/admin/predictions`: every AI output, newest first (private texts redacted by the API). */
export function listPredictions(
  f: PredictionFilters,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<Page<AiPredictionLog>> {
  return unwrap(
    api.GET("/api/v1/ai/admin/predictions", {
      params: {
        query: {
          task: f.task || undefined,
          source: f.source || undefined,
          target_type: f.target_type || undefined,
          target_id: f.target_id || undefined,
          cursor: cursor ?? undefined,
          limit: 50,
        },
      },
      signal,
    }),
  );
}

/** `GET /ai/admin/models`. */
export function listModels(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/ai/admin/models", { signal }));
}

/** `GET /ai/admin/models/{name}`. Errors: model_not_found. */
export function getModel(name: string, signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/ai/admin/models/{name}", { params: { path: { name } }, signal }));
}

/** `GET /ai/admin/models/{name}/versions`: every trained version with its metrics. */
export function listVersions(name: string, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/ai/admin/models/{name}/versions", { params: { path: { name } }, signal }),
  );
}

/** `POST /ai/admin/models/{name}/versions/{version}/activate` (admin, audited). */
export function activateVersion(name: string, version: number) {
  return unwrap(
    api.POST("/api/v1/ai/admin/models/{name}/versions/{version}/activate", {
      params: { path: { name, version } },
    }),
  );
}

/** `POST /ai/admin/models/{name}/retrain` (admin, audited). Errors: not_enough_data. */
export function retrainModel(name: string) {
  return unwrap(api.POST("/api/v1/ai/admin/models/{name}/retrain", { params: { path: { name } } }));
}

/** `POST /ai/admin/models/{name}/predict`: the playground (the active version's answer is logged). */
export function tryModel(name: string, body: AiTryIn) {
  return unwrap(
    api.POST("/api/v1/ai/admin/models/{name}/predict", { params: { path: { name } }, body }),
  );
}

/** `GET /ai/admin/models/{name}/examples`: what staff taught the model, newest first. */
export function listExamples(
  name: string,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<Page<AiExample>> {
  return unwrap(
    api.GET("/api/v1/ai/admin/models/{name}/examples", {
      params: { path: { name }, query: { cursor: cursor ?? undefined, limit: 30 } },
      signal,
    }),
  );
}

/** `POST /ai/admin/models/{name}/examples` (audited). Errors: invalid_label, invalid_text. */
export function addExample(name: string, text: string, label: string) {
  return unwrap(
    api.POST("/api/v1/ai/admin/models/{name}/examples", {
      params: { path: { name } },
      body: { text, label },
    }),
  );
}

export interface AlertFilters {
  status: "open" | "resolved" | "all";
  kind?: string | null;
}

/** `GET /ai/admin/watcher`: the watcher's findings (facts and ids, never a verdict). */
export function listAlerts(
  f: AlertFilters,
  cursor: string | null,
  signal?: AbortSignal,
  limit = 100,
): Promise<Page<WatcherAlert>> {
  return unwrap(
    api.GET("/api/v1/ai/admin/watcher", {
      params: {
        query: {
          status: f.status,
          kind: f.kind || undefined,
          cursor: cursor ?? undefined,
          limit,
        },
      },
      signal,
    }),
  );
}

/** `POST /ai/admin/watcher/run`: run the watcher now (it also runs every hour). */
export function runWatcher() {
  return unwrap(api.POST("/api/v1/ai/admin/watcher/run", {}));
}

/** `POST /ai/admin/watcher/{alert_id}/resolve` (audited). Errors: already_resolved. */
export function resolveAlert(id: string, note: string) {
  return unwrap(
    api.POST("/api/v1/ai/admin/watcher/{alert_id}/resolve", {
      params: { path: { alert_id: id } },
      body: { note },
    }),
  );
}

export interface TermFilters {
  q?: string | null;
  category?: string | null;
  active?: boolean;
}

/** `GET /ai/admin/glossary`: Derja / Arabizi words, alphabetical. */
export function listTerms(
  f: TermFilters,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<Page<AiTerm>> {
  return unwrap(
    api.GET("/api/v1/ai/admin/glossary", {
      params: {
        query: {
          q: f.q?.trim() || undefined,
          category: f.category || undefined,
          active: f.active,
          cursor: cursor ?? undefined,
          limit: 100,
        },
      },
      signal,
    }),
  );
}

/** `POST /ai/admin/glossary`: add a word, or confirm / correct / deactivate one (same `term`). */
export function upsertTerm(body: AiTermIn) {
  return unwrap(api.POST("/api/v1/ai/admin/glossary", { body }));
}
