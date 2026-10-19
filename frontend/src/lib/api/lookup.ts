import { api, unwrap } from "./client";
import type { components } from "./schema";

type Schemas = components["schemas"];

export const TIERS = [
  "no_reports",
  "under_review",
  "under_final_review",
  "disputed",
  "single_report",
  "multiple_reports",
  "corroborated",
  "resolved",
] as const;

export type Tier = (typeof TIERS)[number];

export function isTier(value: string): value is Tier {
  return (TIERS as readonly string[]).includes(value);
}

export function asTier(value: string): Tier {
  return isTier(value) ? value : "no_reports";
}

export type LookupKind = "store" | "phone" | "carrier";

export type PhotoMatch = "identical" | "same_photo" | "similar";

export type SideFacts = Omit<Schemas["SideOut"], "tier"> & { tier: Tier };
export type StoreFacts = Schemas["StoreFactsOut"];
export type PhotoExample = Omit<Schemas["PhotoExampleOut"], "match"> & { match: PhotoMatch };
export type PhotoFacts = Omit<Schemas["PhotosOut"], "examples"> & { examples: PhotoExample[] };
export type CommerceFacts = Schemas["CommerceOut"];
export type BuyerReport = Omit<Schemas["BuyerReportOut"], "tier"> & { tier: Tier };
export type DeliveryAgentReport = Omit<Schemas["AgentReportOut"], "tier"> & { tier: Tier };
export type CarrierStats = Schemas["CarrierStatsOut"];

export type LookupResult = Schemas["LookupOut"];

type LookupBase = Omit<
  LookupResult,
  | "kind"
  | "claims_by_buyers"
  | "claims_by_sellers"
  | "buyer_report"
  | "photos"
  | "commerce"
  | "claims_as_delivery"
  | "delivery_agent_report"
  | "delivery_stats"
  | "store"
>;

export interface StoreLookup extends LookupBase {
  kind: "store";
  claims_by_buyers: SideFacts;
  store: StoreFacts | null;
  photos: PhotoFacts | null;
  commerce: CommerceFacts | null;
  claims_by_sellers: null;
  buyer_report: null;
  claims_as_delivery: null;
  delivery_agent_report: null;
  delivery_stats: null;
}

export interface PhoneLookup extends LookupBase {
  kind: "phone";
  claims_by_buyers: SideFacts;
  claims_by_sellers: SideFacts | null;
  claims_as_delivery: SideFacts | null;
  buyer_report: BuyerReport | null;
  delivery_agent_report: DeliveryAgentReport | null;
  photos: PhotoFacts | null;
  commerce: CommerceFacts | null;
  store: null;
  delivery_stats: null;
}

export interface LookupOptions {
  signal?: AbortSignal;
}

export type PhoneLookupPurpose = "check" | "buyer_check" | "self_check";

export interface PhoneLookupOptions extends LookupOptions {
  purpose?: PhoneLookupPurpose;
}

function normalizeLookup(data: LookupResult): LookupResult {
  return {
    ...data,
    claims_as_delivery: data.claims_as_delivery ?? null,
    delivery_agent_report: data.delivery_agent_report ?? null,
    delivery_stats: data.delivery_stats ?? null,
    store: data.store ?? null,
  };
}

export async function lookupStore(url: string, options: LookupOptions = {}): Promise<StoreLookup> {
  const data = await unwrap(
    api.POST("/api/v1/lookup/store", { body: { url: url.trim() }, signal: options.signal }),
  );
  return normalizeLookup(data) as StoreLookup;
}

export async function lookupPhone(
  phone: string,
  options: PhoneLookupOptions = {},
): Promise<PhoneLookup> {
  const data = await unwrap(
    api.POST("/api/v1/lookup/phone", { body: { phone: phone.trim() }, signal: options.signal }),
  );
  return normalizeLookup(data) as PhoneLookup;
}
