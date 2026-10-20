import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

import type { WhatIfKey } from "./data";

export type WhatIfResult = components["schemas"]["WhatIfOut"];
export type ScoreSide = "seller" | "buyer" | "delivery";

export const SIDES = ["seller", "buyer", "delivery"] as const;

export function isScoreSide(v: string): v is ScoreSide {
  return (SIDES as readonly string[]).includes(v);
}

export const whatIf = (
  clusterId: string,
  side: ScoreSide,
  body: { without_claim_ids: string[]; settings: Partial<Record<WhatIfKey, number>> },
) =>
  unwrap(
    api.POST("/api/v1/moderation/scores/{cluster_id}/{side}/what-if", {
      params: { path: { cluster_id: clusterId, side } },
      body,
    }),
  );
