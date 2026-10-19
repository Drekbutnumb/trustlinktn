import { api, unwrap, unwrapOptional } from "./client";
import type { components } from "./schema";

type Schemas = components["schemas"];

export type Reference = Schemas["ReferenceOut"];
export type ClaimTypeRef = Schemas["ClaimTypeRef"];
export type OutcomeRef = Schemas["OutcomeRef"];
export type CarrierRef = Schemas["CarrierRef"];
export type PaymentMethodRef = Schemas["PaymentMethodRef"];

export type CommunityReference = Schemas["CommunityReferenceOut"];

export interface ReferenceOptions {
  signal?: AbortSignal;
}

export function getReference(options: ReferenceOptions = {}): Promise<Reference> {
  return unwrap(api.GET("/api/v1/reference", { signal: options.signal }));
}

export function getCommunityReference(
  options: ReferenceOptions = {},
): Promise<CommunityReference | null> {
  return unwrapOptional(api.GET("/api/v1/community/reference", { signal: options.signal }));
}
