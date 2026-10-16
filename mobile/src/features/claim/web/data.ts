// SYNCED FROM frontend/src/features/claim/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The claim window's lists (docs/design/claim-desktop.dc.html). Adding a choice, a "who will see
 * what" line or a next step is adding one item here (and its words in `messages/claim.json`).
 * Claim types, evidence kinds and their words come from `GET /reference`, never from here.
 */
import type { IconName } from "@/components/ui";

import type { About } from "./rules";

/** Who the claim is about: the pills of part 1 (`buyer` only for a verified store). */
export const ABOUT_KINDS: readonly { about: About; icon: IconName; storeOnly?: boolean }[] = [
  { about: "store", icon: "storefront" },
  { about: "number", icon: "phone" },
  { about: "company", icon: "van" },
  { about: "buyer", icon: "userCheck", storeOnly: true },
];

/**
 * "Un numéro ou un portefeuille": a plain number, or a wallet whose account is the holder's phone
 * number (sent as `{type: payment_handle, provider}`; the backend's PHONE_BASED_WALLETS).
 */
export const NUMBER_PROVIDERS = ["phone", "d17", "flouci"] as const;
export type NumberProvider = (typeof NUMBER_PROVIDERS)[number];

/** A delivery report: the company itself, or (a verified store only) one of its agents. */
export const COMPANY_TARGETS = ["company", "agent"] as const;
export type CompanyTarget = (typeof COMPANY_TARGETS)[number];

/**
 * The proofs asked for when no type is picked ("CE QUI EST DEMANDÉ", tagged "recommandé"): a
 * picked type asks for its own `required_evidence` (from `GET /reference`) first.
 */
export const RECOMMENDED_KINDS: Readonly<Record<About, readonly string[]>> = {
  store: ["chat_screenshot", "payment_receipt", "item_photo"],
  number: ["chat_screenshot", "payment_receipt"],
  company: ["delivery_slip", "tracking_screenshot", "chat_screenshot"],
  buyer: ["delivery_slip", "chat_screenshot"],
};

/** The kind a file added without a kind gets ("Glissez vos captures ici", Ctrl V). */
export const FREE_KIND = "other";

/** Who sees what: one set of lines per privacy, keys of `claim.sees.<set>.<key>`. */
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

/** "CE QUI SE PASSE ENSUITE", in order: keys of `claim.nexts.<set>.<key>`. */
export const NEXTS: Readonly<Record<"public" | "private", readonly string[]>> = {
  public: ["checks", "online", "answer"],
  private: ["checks", "review", "answer"],
};

/** The sent screen's "ENSUITE" lines: keys of `claim.sent.steps.<set>.<key>`. */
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

/** "SIGNALEMENT PRIVÉ": who sees a private report, per kind of target (`claim.private.<set>`). */
export type PrivateSet = "number" | "buyer" | "agent";
export const PRIVATE_LINES: Readonly<Record<PrivateSet, readonly string[]>> = {
  number: ["you", "party", "checkers"],
  buyer: ["you", "party", "stores"],
  agent: ["you", "party", "stores"],
};

/**
 * What the helper could not find (`missing[].code` of `POST /ai/claim-helper`): the field each
 * one goes to, so its button focuses that field ("L'aide n'a pas trouvé : Quel montant ?").
 */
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

/** The statuses an open claim can have: the open-dispute notice words them. */
export const OPEN_STATUSES = ["submitted", "awaiting_response", "disputed", "unanswered"] as const;

/** The ids of the fields a missing fact focuses. */
export const FIELD_IDS: Readonly<Record<AskField, string>> = {
  date: "cl-date",
  amount: "cl-amount",
  story: "cl-story",
  target: "cl-target",
  carrier: "cl-carrier",
  proofs: "cl-proofs",
};

/** How many lines "Les faits, jour par jour" holds (`ClaimIn.timeline`: 30 at most). */
export const TIMELINE_MAX = 30;
