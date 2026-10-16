// SYNCED FROM frontend/src/features/delivery/api.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The delivery companies page's calls (api map 3.2): public, no sign-in. Companies only: an
 * individual delivery agent is never listed, looked up or named here (hard rule).
 *
 * - `listCompanies()`: `GET /lookup/carriers`, every active company with the facts on the claims
 *   against it and its delivery stats;
 * - `lookupCompany(code)`: `POST /lookup/carrier` (rate-limited per IP), the claims against the
 *   company as a delivery company (tier and counts) and its delivery stats;
 * - `listCompanyDisputes(code)`: `GET /public/companies/{code}/disputes`, its public disputes
 *   (masked copies only; the buyer is the anonymous "Acheteur").
 */
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";

type Schemas = components["schemas"];

export type Company = Schemas["CarrierOut"];
export type CompanyLookup = Schemas["LookupOut"];
export type CompanyStats = Schemas["CarrierStatsOut"];
export type CompanyClaims = Schemas["SideOut"];
export type DisputeCard = Schemas["DisputeCardOut"];
export type DisputePage = Schemas["DisputePageOut"];

export function listCompanies(signal?: AbortSignal): Promise<Company[]> {
  return unwrap(api.GET("/api/v1/lookup/carriers", { signal }));
}

export function lookupCompany(code: string, signal?: AbortSignal): Promise<CompanyLookup> {
  return unwrap(api.POST("/api/v1/lookup/carrier", { body: { carrier: code }, signal }));
}

/** One page of the company's public disputes (newest activity first). */
export function listCompanyDisputes(
  code: string,
  cursor: string | null,
  signal?: AbortSignal,
): Promise<DisputePage> {
  return unwrap(
    api.GET("/api/v1/public/companies/{code}/disputes", {
      params: { path: { code }, query: { cursor: cursor ?? undefined, limit: 10 } },
      signal,
    }),
  );
}
