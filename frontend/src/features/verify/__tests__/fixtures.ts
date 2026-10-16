/** Shared data of the Vérifier tests: a reference, lookups as the API returns them. */
import type { PhoneLookup, Reference } from "@/lib/api";

const words = (fr: string) => ({ fr, ar: fr, en: fr });

/** `GET /reference`, only the parts the page reads. */
export const REFERENCE = {
  claim_types: [],
  evidence_kinds: [
    {
      code: "purchase_receipt",
      name: words("Reçu d'achat"),
      descriptions: words(""),
      description: "",
    },
    { code: "delivery_slip", name: words("Bordereau"), descriptions: words(""), description: "" },
    { code: "chat_screenshot", name: words("Capture"), descriptions: words(""), description: "" },
  ],
  rating_proof_kinds: ["purchase_receipt", "delivery_slip", "parcel_label"],
  carriers: [{ code: "colisexpress", name: "ColisExpress", website: null }],
  platforms: [],
  claim_outcomes: [],
  payment_methods: [],
  order_channels: [],
  label_words: [],
  limits: { evidence_max_image_mb: 15, evidence_max_pdf_mb: 10 },
  names: {},
  descriptions: {},
} as unknown as Reference;

/** Raw-result helpers for a mocked `api` (what `unwrap` reads). */
export function ok<T>(data: T) {
  return Promise.resolve({ data, response: new Response(null, { status: 200 }) });
}

export function fail(status: number, code: string) {
  return Promise.resolve({
    error: { error: { code, message: code } },
    response: new Response(null, { status }),
  });
}

const side = (extra: Partial<PhoneLookup["claims_by_buyers"]> = {}) => ({
  under_review: 0,
  under_review_by_type: {},
  under_final_review: 0,
  under_final_review_by_type: {},
  reviewed_total: 0,
  by_type: {},
  by_status: {},
  by_outcome: {},
  tier: "no_reports" as const,
  ...extra,
});

/** A number's report as the API returns it. */
export function phoneResult(extra: Partial<PhoneLookup> = {}): PhoneLookup {
  return {
    kind: "phone",
    display: "+216 29 ••• •07",
    is_self: false,
    link_unresolved: false,
    claims_by_buyers: side(),
    claims_by_sellers: null,
    claims_as_delivery: null,
    buyer_report: null,
    delivery_agent_report: null,
    photos: null,
    commerce: null,
    store: null,
    delivery_stats: null,
    reports: [],
    timeline: [],
    since_last_check: null,
    ...extra,
  } as PhoneLookup;
}

export { side };
