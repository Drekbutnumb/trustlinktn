/**
 * "Modération › Rapports acheteurs" (`/api/v1/moderation/buyer-reports/*`): trace the code printed
 * on a buyer report, revoke or give back a store's buyer reports, the accounts whose buyer checks
 * far exceed their orders. The code travels in the request body, never in the address.
 */
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

export type Trace = components["schemas"]["BuyerReportTraceOut"];
export type Flag = components["schemas"]["BuyerCheckFlagOut"];
export type Flags = components["schemas"]["BuyerCheckFlagsOut"];
export type Revocation = components["schemas"]["BuyerReportRevocationOut"];
export type CheckNumbers = components["schemas"]["BuyerCheckNumbersOut"];
export type FlagStatus = Flag["status"];

export const traceCode = (code: string) =>
  unwrap(api.POST("/api/v1/moderation/buyer-reports/trace", { body: { code } }));

export const listFlags = (status: FlagStatus, signal?: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/moderation/buyer-reports/flags", {
      params: { query: { status, limit: 100 } },
      signal,
    }),
  );

export const clearFlag = (flagId: string, reason: string) =>
  unwrap(
    api.POST("/api/v1/moderation/buyer-reports/flags/{flag_id}/clear", {
      params: { path: { flag_id: flagId } },
      body: { reason },
    }),
  );

/** The account's checks show the store side only, never a buyer report, until given back. */
export const revokeReports = (userId: string, reason: string, flagId?: string | null) =>
  unwrap(
    api.POST("/api/v1/moderation/buyer-reports/accounts/{user_id}/revoke", {
      params: { path: { user_id: userId } },
      body: { reason, flag_id: flagId ?? null },
    }),
  );

export const restoreReports = (userId: string, reason: string) =>
  unwrap(
    api.POST("/api/v1/moderation/buyer-reports/accounts/{user_id}/restore", {
      params: { path: { user_id: userId } },
      body: { reason },
    }),
  );
