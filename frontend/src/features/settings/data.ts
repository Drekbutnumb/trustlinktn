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
export const ALL_SECTIONS = Object.keys(ICONS) as SectionKey[];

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

export const CHANNELS: { key: Channel; icon: IconName; color: string }[] = [
  { key: "app", icon: "bell", color: "var(--step-blue)" },
  { key: "whatsapp", icon: "chat", color: "var(--step-mint)" },
  { key: "email", icon: "mail", color: "var(--step-amber)" },
  { key: "push", icon: "phone", color: "var(--step-review)" },
];

export const QUIET_PRESETS: [number, number][] = [
  [22, 7],
  [0, 8],
  [23, 6],
];

export const NOTE_CHOICES = ["none", "after_17", "call_first"] as const;

export const LANGUAGES = ["fr", "ar", "en"] as const;

export const TICKET_FILTERS = ["all", "open", "handled"] as const;

export const UNDO_MS = 5000;

export const SANCTION_KINDS = [
  "filing_suspended",
  "lookups_suspended",
  "account_suspended",
  "buyer_checks_revoked",
] as const;

export const APPEAL_MIN_CHARS = 20;
export const APPEAL_MAX_CHARS = 3000;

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

export const VERIFICATION_STATES = [
  "pending",
  "checking",
  "pending_review",
  "verified",
  "failed",
  "expired",
  "rejected",
] as const;

export const APPEAL_STATES = ["open", "upheld", "overturned"] as const;
export const APPEAL_TARGETS = ["claim_outcome", "ownership_rejection", "sanction"] as const;

export const REVERIFY_DAYS = 14;

export const NOTIFICATION_GROUPS = {
  buyer: ["orders", "msgs", "disputes", "follow", "stock", "replies"],
  store: ["orders", "msgs", "questions", "reviews", "disputes", "stock", "returns", "cash"],
} as const;
