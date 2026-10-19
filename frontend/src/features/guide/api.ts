import { api, unwrap, type components } from "@/lib/api";

import type { GuideAction } from "./data";

export type GuideServer = components["schemas"]["GuideOut"];

export function getGuide(signal?: AbortSignal): Promise<GuideServer> {
  return unwrap(api.GET("/api/v1/me/guide", { signal }));
}

export function putGuide(
  action: GuideAction,
  chapter?: string | null,
  step?: string | null,
): Promise<GuideServer> {
  return unwrap(
    api.PUT("/api/v1/me/guide", {
      body: { action, chapter: chapter ?? null, step: step ?? null },
    }),
  );
}
