/** Shared fakes for the API tests: JSON responses, the error envelope, a routed fetch. */
import { vi } from "vitest";

import type { components } from "../schema";

export function json(
  status: number,
  body: unknown,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

export function envelope(
  status: number,
  code: string,
  extra: Record<string, unknown> = {},
  headers: Record<string, string> = {},
): Response {
  return json(status, { error: { code, message: `msg ${code}`, ...extra } }, headers);
}

export function tokenOut(accessToken: string): components["schemas"]["TokenOut"] {
  return {
    access_token: accessToken,
    token_type: "bearer",
    expires_in: 900,
    refresh_token: null,
    user_id: "u1",
    role: "user",
    is_new: false,
    deletion_cancelled: false,
  };
}

export const ME: components["schemas"]["MeOut"] = {
  id: "u1",
  phone: "+216 ** *** *56",
  role: "user",
  status: "active",
  display_name: "Amira B.",
  nickname: null,
  full_name: null,
  email: null,
  email_verified: false,
  account_type: null,
  has_password: false,
  language: "fr",
  verified_store: false,
  represented_carriers: [],
  unread_notifications: 0,
  preferences: { personalization: true },
};

export const SIDE: components["schemas"]["SideOut"] = {
  under_review: 1,
  under_review_by_type: { not_delivered: 1 },
  under_final_review: 0,
  under_final_review_by_type: {},
  reviewed_total: 2,
  by_type: { not_delivered: 2 },
  by_status: { disputed: 1, closed_by_moderation: 1 },
  by_outcome: { resolved_refunded: 1 },
  tier: "multiple_reports",
};

export const STORE_LOOKUP: components["schemas"]["LookupOut"] = {
  kind: "store",
  display: "instagram.com/demo.store",
  claims_by_buyers: SIDE,
  claims_by_sellers: null,
  buyer_report: null,
  is_self: false,
  photos: { photos_indexed: 12, also_on_other_stores: 3, originals_registered: 0, examples: [] },
  commerce: {
    orders_delivered_confirmed: 4,
    distinct_buyers: 3,
    ratings: { count: 0, averages: null, average: null },
  },
  store: {
    owner_verified: true,
    verified_since: "2026-08-01",
    first_seen: "2026-01-10",
    current_handle: "demo.store",
    previous_handles: ["old.store"],
    name_changes: 1,
    business_phone: null,
    profile_id: null,
    name: null,
    reviewed_claims: 2,
    answered: 1,
    settled: 1,
  },
  link_unresolved: false,
  reports: [],
  timeline: [],
  since_last_check: null,
};

export type Responder = (request: Request, hit: number) => Response | Promise<Response>;

/**
 * A fetch mock routed by pathname. Each responder gets how many times its route
 * was hit so far (1-based). Unknown paths answer `404 not_found`.
 */
export function routedFetch(routes: Record<string, Responder>) {
  const hits = new Map<string, number>();
  const calls: Request[] = [];
  const mock = vi.fn(async (request: Request): Promise<Response> => {
    calls.push(request.clone());
    const path = new URL(request.url).pathname;
    const hit = (hits.get(path) ?? 0) + 1;
    hits.set(path, hit);
    const responder = routes[path];
    if (!responder) return envelope(404, "not_found");
    return responder(request, hit);
  });
  return {
    fetch: mock,
    calls,
    callsTo: (path: string) => calls.filter((r) => new URL(r.url).pathname === path),
  };
}
