// SYNCED FROM frontend/src/lib/api/lookup.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Lookups (api map 3.1 store scanner, 5.8 check a number, 6.5 buyer check).
 *
 * Facts only: the API never returns a verdict or a score, and neither do these
 * helpers. `tier` describes the evidence state of the reports, never the person
 * (wording table in api map 2.7). Inputs travel in POST bodies, never in URLs.
 */
import { api, unwrap } from "./client";
import type { components } from "./schema";

type Schemas = components["schemas"];

/** Evidence-state tiers (api map 2.7), in the order of the level map. */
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

/** A tier from the API, or `no_reports` for a value this build does not know. */
export function asTier(value: string): Tier {
  return isTier(value) ? value : "no_reports";
}

/** What was looked up: `LookupOut.kind`. */
export type LookupKind = "store" | "phone" | "carrier";

/** `PhotoExampleOut.match` (3.1). */
export type PhotoMatch = "identical" | "same_photo" | "similar";

/** One side of the reports (3.1 `SideOut`): counts by type / status / outcome + tier. */
export type SideFacts = Omit<Schemas["SideOut"], "tier"> & { tier: Tier };
export type StoreFacts = Schemas["StoreFactsOut"];
export type PhotoExample = Omit<Schemas["PhotoExampleOut"], "match"> & { match: PhotoMatch };
export type PhotoFacts = Omit<Schemas["PhotosOut"], "examples"> & { examples: PhotoExample[] };
export type CommerceFacts = Schemas["CommerceOut"];
export type BuyerReport = Omit<Schemas["BuyerReportOut"], "tier"> & { tier: Tier };
export type DeliveryAgentReport = Omit<Schemas["AgentReportOut"], "tier"> & { tier: Tier };
export type CarrierStats = Schemas["CarrierStatsOut"];

/** The raw union the API returns for every lookup kind. */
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

/**
 * `POST /lookup/store` (3.1). Unknown store = all zeros, `link_unresolved` = a share
 * link we could not open (ask for the page address). Never "clean": say
 * "no reports on record".
 */
export interface StoreLookup extends LookupBase {
  kind: "store";
  /** Reports filed by buyers about this store. */
  claims_by_buyers: SideFacts;
  /** Owner verified, handle history ("renaming doesn't erase history"), response record. */
  store: StoreFacts | null;
  /** "X of Y photos also on other stores" with side-by-side examples. */
  photos: PhotoFacts | null;
  /** Buyer-confirmed orders and ratings (never mixed with claims into one score). */
  commerce: CommerceFacts | null;
  /** Phone-only sides: always null for a store (api map 3.1 "other fields null"). */
  claims_by_sellers: null;
  buyer_report: null;
  claims_as_delivery: null;
  delivery_agent_report: null;
  delivery_stats: null;
}

/**
 * `POST /lookup/phone` (5.8, 5.7, 6.5). What is filled depends on who asks:
 * everyone sees `claims_by_buyers`; the number's owner (`is_self`) and staff see
 * `claims_by_sellers` / `claims_as_delivery`; a store verified for 7+ days gets the
 * watermarked `buyer_report` / `delivery_agent_report`. Everything else is null.
 */
export interface PhoneLookup extends LookupBase {
  kind: "phone";
  claims_by_buyers: SideFacts;
  claims_by_sellers: SideFacts | null;
  claims_as_delivery: SideFacts | null;
  /** Verified store only: show `watermark` over it, never offer share/export. */
  buyer_report: BuyerReport | null;
  delivery_agent_report: DeliveryAgentReport | null;
  photos: PhotoFacts | null;
  commerce: CommerceFacts | null;
  /** Store / carrier-only facts: always null for a number. */
  store: null;
  delivery_stats: null;
}

export interface LookupOptions {
  signal?: AbortSignal;
}

/**
 * Why the number is checked. The API has no such field (5.8 and 6.5 are the same
 * call; the backend decides what the caller may see from their role), so it is not
 * sent: it only documents the call site.
 */
export type PhoneLookupPurpose = "check" | "buyer_check" | "self_check";

export interface PhoneLookupOptions extends LookupOptions {
  purpose?: PhoneLookupPurpose;
}

function normalizeLookup(data: LookupResult): LookupResult {
  // `claims_as_delivery` & co are optional in the schema; make the shape uniform.
  return {
    ...data,
    claims_as_delivery: data.claims_as_delivery ?? null,
    delivery_agent_report: data.delivery_agent_report ?? null,
    delivery_stats: data.delivery_stats ?? null,
    store: data.store ?? null,
  };
}

/**
 * Store scanner (api map 3.1): public, no sign-in, 60 / hour / IP.
 *
 * Errors: `invalid_identifier` (not a store link), `auth_required` 401 (a wa.me /
 * phone link: "sign in to check a number"), `rate_limited`.
 */
export async function lookupStore(url: string, options: LookupOptions = {}): Promise<StoreLookup> {
  const data = await unwrap(
    api.POST("/api/v1/lookup/store", { body: { url: url.trim() }, signal: options.signal }),
  );
  return normalizeLookup(data) as StoreLookup;
}

/**
 * Check a number (api map 5.8; buyer check 6.5; self-check 5.7): signed-in, active
 * account, 30 / day / user (own number free, `is_self`). Show `display` (masked),
 * never keep a history of checked numbers.
 *
 * Errors: `lookups_suspended` 403, `rate_limited` 429, `invalid_identifier` 422,
 * `unauthorized` / `auth_required` 401 when signed out.
 */
export async function lookupPhone(
  phone: string,
  options: PhoneLookupOptions = {},
): Promise<PhoneLookup> {
  const data = await unwrap(
    api.POST("/api/v1/lookup/phone", { body: { phone: phone.trim() }, signal: options.signal }),
  );
  return normalizeLookup(data) as PhoneLookup;
}
