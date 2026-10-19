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

export function getOverview(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/ai/admin/overview", { signal }));
}

const BRIEFING_LANGUAGES = ["fr", "ar", "en"] as const;
type BriefingLanguage = (typeof BRIEFING_LANGUAGES)[number];

export function getBriefing(locale: string, signal?: AbortSignal) {
  const language = (BRIEFING_LANGUAGES as readonly string[]).includes(locale)
    ? (locale as BriefingLanguage)
    : undefined;
  return unwrap(api.GET("/api/v1/ai/admin/briefing", { params: { query: { language } }, signal }));
}

export function getRouter(days: number, signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/ai/admin/router", { params: { query: { days } }, signal }));
}

export interface PredictionFilters {
  task?: string | null;
  source?: "internal" | "external" | "rules" | null;
  target_type?: string | null;
  target_id?: string | null;
}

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

export function listModels(signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/ai/admin/models", { signal }));
}

export function getModel(name: string, signal?: AbortSignal) {
  return unwrap(api.GET("/api/v1/ai/admin/models/{name}", { params: { path: { name } }, signal }));
}

export function listVersions(name: string, signal?: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/ai/admin/models/{name}/versions", { params: { path: { name } }, signal }),
  );
}

export function activateVersion(name: string, version: number) {
  return unwrap(
    api.POST("/api/v1/ai/admin/models/{name}/versions/{version}/activate", {
      params: { path: { name, version } },
    }),
  );
}

export function retrainModel(name: string) {
  return unwrap(api.POST("/api/v1/ai/admin/models/{name}/retrain", { params: { path: { name } } }));
}

export function tryModel(name: string, body: AiTryIn) {
  return unwrap(
    api.POST("/api/v1/ai/admin/models/{name}/predict", { params: { path: { name } }, body }),
  );
}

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

export function runWatcher() {
  return unwrap(api.POST("/api/v1/ai/admin/watcher/run", {}));
}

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

export function upsertTerm(body: AiTermIn) {
  return unwrap(api.POST("/api/v1/ai/admin/glossary", { body }));
}
