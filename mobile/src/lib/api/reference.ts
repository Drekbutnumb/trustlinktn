// SYNCED FROM frontend/src/lib/api/reference.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Reference data (api map 2.6, 3.7): forms are data, never hardcoded lists.
 * Load once per session (`useReference()` in hooks.ts caches it); admins can
 * change it any time.
 */
import { api, unwrap, unwrapOptional } from "./client";
import type { components } from "./schema";

type Schemas = components["schemas"];

/** `GET /reference`: claim types (+ required evidence groups), kinds, platforms, carriers, outcomes, payment methods, label words, limits. */
export type Reference = Schemas["ReferenceOut"];
export type ClaimTypeRef = Schemas["ClaimTypeRef"];
export type OutcomeRef = Schemas["OutcomeRef"];
export type CarrierRef = Schemas["CarrierRef"];
export type PaymentMethodRef = Schemas["PaymentMethodRef"];

/** `GET /community/reference`: post kinds, reaction kinds, report reasons, limits. */
export type CommunityReference = Schemas["CommunityReferenceOut"];

export interface ReferenceOptions {
  signal?: AbortSignal;
}

/** Public, no sign-in (api map 2.6). */
export function getReference(options: ReferenceOptions = {}): Promise<Reference> {
  return unwrap(api.GET("/api/v1/reference", { signal: options.signal }));
}

/**
 * Public (api map 3.7). Feature-detect: resolves `null` on 404, which means the
 * communities module is switched off (`COMMUNITY_ENABLED=false`): hide it.
 */
export function getCommunityReference(
  options: ReferenceOptions = {},
): Promise<CommunityReference | null> {
  return unwrapOptional(api.GET("/api/v1/community/reference", { signal: options.signal }));
}
