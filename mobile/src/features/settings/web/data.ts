// SYNCED FROM frontend/src/features/settings/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Lists of the settings page (drawing settings-desktop), as data: adding one is adding one item,
 * with its words in `messages/settings.json`.
 */
import type { IconName } from "@/components/ui";

export type SectionKey =
  | "account"
  | "shop"
  | "privacy"
  | "notifications"
  | "delivery"
  | "selling"
  | "security"
  | "restrictions"
  | "tickets"
  | "help";
export type Audience = "buyer" | "store";

const ICONS: Record<SectionKey, IconName> = {
  account: "user",
  shop: "storefront",
  privacy: "eyeOff",
  notifications: "bell",
  delivery: "truck",
  selling: "truck",
  security: "shield",
  restrictions: "scale",
  tickets: "clipboard",
  help: "info",
};

/** Each section's colour (its spine, its number and its mark in the list on the left). */
const COLORS: Record<SectionKey, string> = {
  account: "var(--step-blue)",
  shop: "var(--step-amber)",
  privacy: "var(--step-mint)",
  notifications: "var(--step-amber)",
  delivery: "var(--step-amber)",
  selling: "var(--step-amber)",
  security: "var(--step-mint)",
  restrictions: "var(--step-review)",
  tickets: "var(--step-blue)",
  help: "var(--step-review)",
};

/**
 * The sections, in order (numbered 01, 02… on the left), per audience: a buyer and a store do not
 * have the same settings (a store gets "Boutique" and "Vente et livraison"). URL: `/settings/<key>`.
 * "Restrictions et recours" (frontend-api-map 5.5) sits with the moderators' sections.
 */
const ORDER: Record<Audience, readonly SectionKey[]> = {
  buyer: [
    "account",
    "privacy",
    "notifications",
    "delivery",
    "security",
    "restrictions",
    "tickets",
    "help",
  ],
  store: [
    "account",
    "shop",
    "privacy",
    "notifications",
    "selling",
    "security",
    "restrictions",
    "tickets",
    "help",
  ],
};
export function sectionsFor(
  audience: Audience,
): { key: SectionKey; icon: IconName; color: string }[] {
  return ORDER[audience].map((key) => ({ key, icon: ICONS[key], color: COLORS[key] }));
}
/** Every section key (a URL may name any; the page falls back for the other audience). */
export const ALL_SECTIONS = Object.keys(ICONS) as SectionKey[];

/** Each section's searchable lines (the "/" search looks in all of them), per audience. */
export const SEARCH_LINES: Record<Audience, Partial<Record<SectionKey, readonly string[]>>> = {
  buyer: {
    account: ["nickname", "fullName", "email", "phone", "password", "language", "look"],
    privacy: ["finished", "governorate", "looked", "hidden", "data", "delete"],
    notifications: ["groups", "quiet"],
    delivery: ["addresses", "phone2", "note"],
    security: ["devices", "alert", "lastSignIn"],
    restrictions: ["sanctions", "appeals"],
    tickets: ["tickets", "newTicket"],
    help: ["help"],
  },
  store: {
    account: ["nickname", "fullName", "email", "phone", "password", "language", "look"],
    shop: ["proNumber", "name", "sells", "pause", "page", "accounts"],
    privacy: ["showNumber", "questions", "hidden", "data", "close"],
    notifications: ["groups", "quiet", "daily"],
    selling: ["pickup", "ownDelivery", "dashboard"],
    security: ["devices", "alert", "lastSignIn"],
    restrictions: ["sanctions", "appeals"],
    tickets: ["tickets", "newTicket"],
    help: ["help"],
  },
};

export type Channel = "app" | "whatsapp" | "email" | "push";

/**
 * The notification channels, as columns (the "mixing desk"): the bell, WhatsApp, e-mail and the
 * phone app's notifications (`push`, decisions "Phone app — push notifications").
 */
export const CHANNELS: { key: Channel; icon: IconName; color: string }[] = [
  { key: "app", icon: "bell", color: "var(--step-blue)" },
  { key: "whatsapp", icon: "chat", color: "var(--step-mint)" },
  { key: "email", icon: "mail", color: "var(--step-amber)" },
  { key: "push", icon: "phone", color: "var(--step-review)" },
];

/** Quiet hours' ready choices [start, end]. */
export const QUIET_PRESETS: [number, number][] = [
  [22, 7],
  [0, 8],
  [23, 6],
];

/** The word for the delivery person (the default added to every order). */
export const NOTE_CHOICES = ["none", "after_17", "call_first"] as const;

/** The three languages, each with a real sentence. */
export const LANGUAGES = ["fr", "ar", "en"] as const;

/** Ticket filters. */
export const TICKET_FILTERS = ["all", "open", "handled"] as const;

/** How long "Annuler" stays after a change that saved itself (drawing: five seconds). */
export const UNDO_MS = 5000;

/** The kinds of restriction the page has words for (a new kind shows its code). */
export const SANCTION_KINDS = [
  "filing_suspended",
  "lookups_suspended",
  "account_suspended",
  "buyer_checks_revoked",
] as const;

/** The shortest appeal the API takes (`AppealIn.text`). */
export const APPEAL_MIN_CHARS = 20;
export const APPEAL_MAX_CHARS = 3000;

/** The answers of an automatic page check the page has words for (`last_check_result`). */
export const CHECK_RESULTS = [
  "code_found",
  "code_not_found",
  "code_in_page_body",
  "blocked",
  "not_found",
  "error",
  "other_account",
  "store_already_verified",
] as const;

/** The states of one of her verification attempts the page has words for. */
export const VERIFICATION_STATES = [
  "pending",
  "checking",
  "pending_review",
  "verified",
  "failed",
  "expired",
  "rejected",
] as const;

/** The appeal states (`open`, `upheld`, `overturned`) and what was appealed. */
export const APPEAL_STATES = ["open", "upheld", "overturned"] as const;
export const APPEAL_TARGETS = ["claim_outcome", "ownership_rejection", "sanction"] as const;

/** The days before a social verification's end when "Revérifier" is offered (it lasts 90 days). */
export const REVERIFY_DAYS = 14;

/** The notification groups the page has words for (the API's codes; a new one shows its code). */
export const NOTIFICATION_GROUPS = {
  buyer: ["orders", "msgs", "disputes", "follow", "stock", "replies"],
  store: ["orders", "msgs", "questions", "reviews", "disputes", "stock", "returns", "cash"],
} as const;
