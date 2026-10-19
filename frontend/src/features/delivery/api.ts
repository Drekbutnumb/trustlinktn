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
