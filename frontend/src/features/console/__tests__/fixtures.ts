/**
 * API shapes for the console tests (facts of the demo seed, docs/demo-script.md).
 * `display` is what the backend sends (`ParsedProfile.display`): `<platform>: @<handle>`,
 * or `<platform>: <url>` for a share link it could not open.
 */
import type { Reference, SideFacts, StoreLookup } from "@/lib/api";

export function side(overrides: Partial<SideFacts> = {}): SideFacts {
  return {
    under_review: 0,
    under_review_by_type: {},
    under_final_review: 0,
    under_final_review_by_type: {},
    reviewed_total: 0,
    by_type: {},
    by_status: {},
    by_outcome: {},
    tier: "no_reports",
    ...overrides,
  };
}

function base(overrides: Partial<StoreLookup> = {}): StoreLookup {
  return {
    kind: "store",
    display: "instagram: @nouvelle.boutique.demo",
    claims_by_buyers: side(),
    claims_by_sellers: null,
    buyer_report: null,
    claims_as_delivery: null,
    delivery_agent_report: null,
    delivery_stats: null,
    is_self: false,
    photos: null,
    commerce: null,
    store: null,
    link_unresolved: false,
    reports: [],
    timeline: [],
    since_last_check: null,
    ...overrides,
  };
}

/** `tiktok.com/@bestdeals.tn.demo`: 3 independent buyers, not answered, 4/4 photos elsewhere, renamed once. */
export const CORROBORATED: StoreLookup = base({
  display: "tiktok: @bestdeals.tn.demo",
  claims_by_buyers: side({
    reviewed_total: 3,
    by_type: { different_product: 2, preorder_not_delivered: 1 },
    by_status: { unanswered: 3 },
    by_outcome: { unanswered: 3 },
    tier: "corroborated",
  }),
  store: {
    owner_verified: false,
    verified_since: null,
    first_seen: "2026-05-12",
    current_handle: "bestdeals.tn.demo",
    previous_handles: ["bestdeals.demo"],
    name_changes: 1,
    business_phone: null,
    profile_id: null,
    name: null,
    reviewed_claims: 3,
    answered: 0,
    settled: 0,
  },
  photos: { photos_indexed: 4, also_on_other_stores: 4, originals_registered: 0, examples: [] },
  commerce: {
    orders_delivered_confirmed: 0,
    distinct_buyers: 0,
    ratings: { count: 0, averages: null, average: null },
  },
});

/** A store outside the seed: all zeros (the API never confirms existence). */
export const UNKNOWN_STORE: StoreLookup = base({
  photos: { photos_indexed: 0, also_on_other_stores: 0, originals_registered: 0, examples: [] },
  commerce: {
    orders_delivered_confirmed: 0,
    distinct_buyers: 0,
    ratings: { count: 0, averages: null, average: null },
  },
});

/** `instagram.com/montres.sousse.demo`: one claim published by the AI fast-track. */
export const UNDER_FINAL_REVIEW: StoreLookup = base({
  display: "instagram: @montres.sousse.demo",
  claims_by_buyers: side({
    under_final_review: 1,
    under_final_review_by_type: { preorder_not_delivered: 1 },
    tier: "under_final_review",
  }),
  store: {
    owner_verified: false,
    verified_since: null,
    first_seen: "2026-09-20",
    current_handle: "montres.sousse.demo",
    previous_handles: [],
    name_changes: 0,
    business_phone: null,
    profile_id: null,
    name: null,
    reviewed_claims: 0,
    answered: 0,
    settled: 0,
  },
});

/**
 * `instagram.com/chic.store.demo`: resolved by agreement, owner verified, confirmed orders.
 * The real answer of the seed: the claim was settled (`settled` 1) without a thread reply
 * (`answered` 0), so the report must never read "the store answered nothing".
 */
export const RESOLVED: StoreLookup = base({
  display: "instagram: @chic.store.demo",
  claims_by_buyers: side({
    reviewed_total: 1,
    by_type: { wrong_variant: 1 },
    by_status: { resolved_by_agreement: 1 },
    by_outcome: { refunded: 1 },
    tier: "resolved",
  }),
  store: {
    owner_verified: true,
    verified_since: "2026-06-01",
    first_seen: "2026-03-03",
    current_handle: "chic.store.demo",
    previous_handles: [],
    name_changes: 0,
    business_phone: null,
    profile_id: null,
    name: null,
    reviewed_claims: 1,
    answered: 0,
    settled: 1,
  },
  photos: { photos_indexed: 6, also_on_other_stores: 0, originals_registered: 6, examples: [] },
  commerce: {
    orders_delivered_confirmed: 4,
    distinct_buyers: 3,
    ratings: { count: 2, averages: null, average: null },
  },
});

/** `facebook.com/mode.sfax.demo`: two reviewed claims, both answered with evidence. */
export const DISPUTED: StoreLookup = base({
  display: "facebook: @mode.sfax.demo",
  claims_by_buyers: side({
    reviewed_total: 2,
    by_type: { different_product: 1, wrong_variant: 1 },
    by_status: { disputed: 2 },
    tier: "disputed",
  }),
  store: {
    owner_verified: true,
    verified_since: "2026-07-10",
    first_seen: "2026-07-02",
    current_handle: "mode.sfax.demo",
    previous_handles: [],
    name_changes: 0,
    business_phone: null,
    profile_id: null,
    name: null,
    reviewed_claims: 2,
    answered: 2,
    settled: 0,
  },
  photos: { photos_indexed: 0, also_on_other_stores: 0, originals_registered: 0, examples: [] },
  commerce: {
    orders_delivered_confirmed: 1,
    distinct_buyers: 1,
    ratings: { count: 0, averages: null, average: null },
  },
});

/** A share link the backend could not open. */
export const UNRESOLVED: StoreLookup = base({
  display: "tiktok: https://vm.tiktok.com/ZMabc123",
  link_unresolved: true,
  reports: [],
  timeline: [],
  since_last_check: null,
});

export const REFERENCE: Reference = {
  order_channels: [],
  claim_types: [
    {
      code: "different_product",
      description: "Received a completely different product than listed",
      name: { fr: "Produit différent", ar: "منتج مختلف", en: "Different product" },
      descriptions: {
        fr: "Produit reçu complètement différent de celui de l'annonce",
        ar: "وصل منتج مختلف تمامًا عن المعروض في الإعلان",
        en: "Received a completely different product than listed",
      },
      direction: "buyer_to_seller",
      required_evidence: [],
      reporter_roles: null,
      response_window_days: 14,
    },
    {
      code: "custom_type",
      description: "A type added by an admin",
      name: { fr: "Type ajouté", ar: "نوع مضاف", en: "Added type" },
      descriptions: { fr: null, ar: null, en: "A type added by an admin" },
      direction: "buyer_to_seller",
      required_evidence: [],
      reporter_roles: null,
      response_window_days: 14,
    },
  ],
  evidence_kinds: [],
  platforms: [],
  carriers: [],
  claim_outcomes: [
    {
      code: "refunded",
      description: "Resolved: refunded",
      name: { fr: "Remboursement", ar: "استرجاع المبلغ", en: "Refund" },
      descriptions: {
        fr: "Résolu : remboursé",
        ar: "سُوّي: استُرجع المبلغ",
        en: "Resolved: refunded",
      },
      category: "resolved",
      set_by: "both_parties",
      applies_to: "all",
    },
    {
      code: "custom_outcome",
      description: "An admin outcome",
      name: { fr: "Issue ajoutée", ar: "نتيجة مضافة", en: "Added outcome" },
      descriptions: { fr: null, ar: null, en: "An admin outcome" },
      category: "moderator",
      set_by: "moderator",
      applies_to: "all",
    },
  ],
  payment_methods: [],
  label_words: [],
  limits: { default_response_window_days: 14 },
  rating_proof_kinds: [],
  names: {
    claim_types: {
      different_product: { fr: "Produit différent", ar: "منتج مختلف", en: "Different product" },
      custom_type: { fr: "Type ajouté", ar: "نوع مضاف", en: "Added type" },
    },
    claim_outcomes: {
      refunded: { fr: "Remboursement", ar: "استرجاع المبلغ", en: "Refund" },
      custom_outcome: { fr: "Issue ajoutée", ar: "نتيجة مضافة", en: "Added outcome" },
    },
    evidence_kinds: {},
    content_report_reasons: {},
    post_kinds: {},
    reaction_kinds: {},
    payment_methods: {},
    platforms: {},
    roles: {},
    store_statuses: {},
    identifier_types: {},
    edge_reasons: {},
    verification_kinds: {},
  },
  descriptions: {
    roles: {},
    store_statuses: {},
    identifier_types: {},
    edge_reasons: {},
    verification_kinds: {},
  },
};

/** The wording hard rule, checked on rendered text (mirrors e2e/fixtures.ts). */
export const LABEL_WORDS = [
  /\barnaqu(e|eur|euse)s?\b/i,
  /\bescroc(s|querie)?\b/i,
  /\bfraud(e|eur|euse|ulent)s?\b/i,
  /\bscam(mer|s)?\b/i,
  /\bcoupable\b/i,
  /\bna[9q]ab\b/i,
  /\b(sûre?|fiable|clean)\b/i,
];
