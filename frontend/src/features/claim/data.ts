import type { IconName } from "@/components/ui";

import type { About } from "./rules";

export const ABOUT_KINDS: readonly { about: About; icon: IconName; storeOnly?: boolean }[] = [
  { about: "store", icon: "storefront" },
  { about: "number", icon: "phone" },
  { about: "company", icon: "van" },
  { about: "buyer", icon: "userCheck", storeOnly: true },
];

export const NUMBER_PROVIDERS = ["phone", "d17", "flouci"] as const;
export type NumberProvider = (typeof NUMBER_PROVIDERS)[number];

export const COMPANY_TARGETS = ["company", "agent"] as const;
export type CompanyTarget = (typeof COMPANY_TARGETS)[number];

export const RECOMMENDED_KINDS: Readonly<Record<About, readonly string[]>> = {
  store: ["chat_screenshot", "payment_receipt", "item_photo"],
  number: ["chat_screenshot", "payment_receipt"],
  company: ["delivery_slip", "tracking_screenshot", "chat_screenshot"],
  buyer: ["delivery_slip", "chat_screenshot"],
};

export const FREE_KIND = "other";

export const SEES: Readonly<
  Record<"public" | "private", readonly { key: string; icon: IconName }[]>
> = {
  public: [
    { key: "party", icon: "eye" },
    { key: "public", icon: "eyeOff" },
    { key: "forever", icon: "deal" },
  ],
  private: [
    { key: "never", icon: "lock" },
    { key: "party", icon: "eye" },
    { key: "forever", icon: "deal" },
  ],
};

export const NEXTS: Readonly<Record<"public" | "private", readonly string[]>> = {
  public: ["checks", "online", "answer"],
  private: ["checks", "review", "answer"],
};

export const SENT_STEPS: Readonly<
  Record<"public" | "private", readonly { key: string; tone: "green" | "line" }[]>
> = {
  public: [
    { key: "checks", tone: "green" },
    { key: "files", tone: "line" },
    { key: "answer", tone: "line" },
  ],
  private: [
    { key: "checks", tone: "green" },
    { key: "party", tone: "line" },
    { key: "others", tone: "line" },
  ],
};

export type PrivateSet = "number" | "buyer" | "agent";
export const PRIVATE_LINES: Readonly<Record<PrivateSet, readonly string[]>> = {
  number: ["you", "party", "checkers"],
  buyer: ["you", "party", "stores"],
  agent: ["you", "party", "stores"],
};

export type AskField = "date" | "amount" | "story" | "target" | "carrier" | "proofs";
const ASKS = [
  ["date", "date"],
  ["date_in_future", "date"],
  ["amount", "amount"],
  ["payment_method", "story"],
  ["product", "story"],
  ["other_side_answer", "story"],
  ["returned_parcel", "story"],
  ["platform", "target"],
  ["delivery_company", "carrier"],
  ["chat_confirmation", "proofs"],
  ["received_item", "proofs"],
  ["tracking", "proofs"],
  ["call_logs", "proofs"],
  ["photo_required", "proofs"],
  ["required_evidence", "proofs"],
] as const satisfies readonly (readonly [string, AskField])[];
export type AskCode = (typeof ASKS)[number][0];
export const ASK_FIELDS: ReadonlyMap<string, AskField> = new Map(ASKS);

export function isAskCode(code: string): code is AskCode {
  return ASK_FIELDS.has(code);
}

export const OPEN_STATUSES = ["submitted", "awaiting_response", "disputed", "unanswered"] as const;

export const FIELD_IDS: Readonly<Record<AskField, string>> = {
  date: "cl-date",
  amount: "cl-amount",
  story: "cl-story",
  target: "cl-target",
  carrier: "cl-carrier",
  proofs: "cl-proofs",
};

export const TIMELINE_MAX = 30;
