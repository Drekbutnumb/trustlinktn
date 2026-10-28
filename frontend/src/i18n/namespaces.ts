import type { AbstractIntlMessages } from "next-intl";

export const WORDS = {
  layout: ["common", "errors"],
  "(app)/layout": ["assistant", "guide", "header", "shell", "staffConsole", "tiers"],
  "(bare)/layout": [],
  "(console)/layout": ["header", "shell", "staffConsole", "tiers"],
  "(site)/layout": ["assistant", "footer", "header", "staffConsole", "tiers"],
  "(app)/check/page": ["claimTypes", "evidenceKinds", "outcomes", "proofs", "verify"],
  "(app)/check/s/[code]/page": ["claimTypes", "evidenceKinds", "outcomes", "publicLinks"],
  "(app)/dashboard/analysis/page": [
    "claimTypes",
    "dashboard",
    "evidenceKinds",
    "outcomes",
    "setup",
  ],
  "(app)/dashboard/delivery/page": [
    "claimTypes",
    "dashboard",
    "evidenceKinds",
    "outcomes",
    "setup",
  ],
  "(app)/dashboard/inbox/page": ["claimTypes", "dashboard", "evidenceKinds", "outcomes", "setup"],
  "(app)/dashboard/market/page": ["claimTypes", "dashboard", "evidenceKinds", "outcomes", "setup"],
  "(app)/dashboard/orders/page": [
    "claimTypes",
    "evidenceKinds",
    "messages",
    "orders",
    "outcomes",
    "proofs",
  ],
  "(app)/dashboard/products/page": ["catalogue"],
  "(app)/dashboard/releases/page": [
    "claimTypes",
    "dashboard",
    "evidenceKinds",
    "outcomes",
    "setup",
  ],
  "(app)/dashboard/reputation/page": [
    "claimTypes",
    "dashboard",
    "evidenceKinds",
    "outcomes",
    "setup",
  ],
  "(app)/dashboard/settings/page": [
    "claimTypes",
    "dashboard",
    "evidenceKinds",
    "outcomes",
    "setup",
  ],
  "(app)/dashboard/stock/page": ["claimTypes", "dashboard", "evidenceKinds", "outcomes", "setup"],
  "(app)/dashboard/today/page": ["claimTypes", "dashboard", "evidenceKinds", "outcomes", "setup"],
  "(app)/disputes/[id]/page": ["claimTypes", "dispute", "evidenceKinds", "outcomes", "proofs"],
  "(app)/disputes/new/page": ["claim", "claimTypes", "evidenceKinds", "outcomes", "proofs"],
  "(app)/disputes/page": ["claimTypes", "evidenceKinds", "myDisputes", "outcomes"],
  "(app)/help/page": [
    "claimTypes",
    "evidenceKinds",
    "impact",
    "info",
    "outcomes",
    "settings",
    "setup",
  ],
  "(app)/home/page": ["claimTypes", "evidenceKinds", "home", "impact", "info", "outcomes", "post"],
  "(app)/market/page": ["market"],
  "(app)/messages/page": ["messages"],
  "(console)/moderation/sign-in/page": [],
  "(console)/moderation/access/page": [],
  "(console)/moderation/staff/page": ["modStaff"],
  "(console)/moderation/page": [
    "claimTypes",
    "evidenceKinds",
    "guide",
    "impact",
    "info",
    "modOverview",
    "outcomes",
  ],
  "(console)/moderation/ai/page": ["modAi", "modClaims", "modFindings"],
  "(console)/moderation/appeals/page": [
    "claimTypes",
    "evidenceKinds",
    "modAppeals",
    "modScore",
    "modStores",
    "outcomes",
  ],
  "(console)/moderation/buyer-reports/page": ["modBuyerReports", "modScore", "modStores"],
  "(console)/moderation/claims/layout": [
    "claimTypes",
    "evidenceKinds",
    "modClaims",
    "modFindings",
    "modIdentity",
    "modScore",
    "modStores",
    "outcomes",
  ],
  "(console)/moderation/community/page": ["claimTypes", "evidenceKinds", "modCommunity", "outcomes"],
  "(console)/moderation/evidence/[id]/page": ["claimTypes", "evidenceKinds", "modEvidence", "outcomes"],
  "(console)/moderation/evidence/page": ["claimTypes", "evidenceKinds", "modEvidence", "outcomes"],
  "(console)/moderation/identity/page": [
    "claimTypes",
    "evidenceKinds",
    "modIdentity",
    "modScore",
    "modStores",
    "outcomes",
  ],
  "(console)/moderation/market/page": ["claimTypes", "evidenceKinds", "modMarket", "outcomes"],
  "(console)/moderation/reviews/page": ["claimTypes", "evidenceKinds", "modReviews", "outcomes"],
  "(console)/moderation/stores/page": ["modScore", "modStores"],
  "(console)/moderation/system/page": ["claimTypes", "evidenceKinds", "modSystem", "outcomes"],
  "(console)/moderation/tickets/[id]/page": ["claimTypes", "evidenceKinds", "modTickets", "outcomes"],
  "(console)/moderation/tickets/page": ["claimTypes", "evidenceKinds", "modTickets", "outcomes"],
  "(console)/moderation/users/[id]/page": ["claimTypes", "evidenceKinds", "modUsers", "outcomes"],
  "(console)/moderation/users/page": ["claimTypes", "evidenceKinds", "modUsers", "outcomes"],
  "(app)/orders/[id]/page": [
    "claimTypes",
    "evidenceKinds",
    "messages",
    "orders",
    "outcomes",
    "proofs",
  ],
  "(app)/orders/page": ["claimTypes", "evidenceKinds", "messages", "orders", "outcomes", "proofs"],
  "(app)/posts/[id]/page": ["claimTypes", "evidenceKinds", "impact", "info", "outcomes", "post"],
  "(app)/privacy/page": ["claimTypes", "evidenceKinds", "impact", "info", "outcomes"],
  "(app)/products/[id]/page": ["market"],
  "(app)/profile/[nickname]/page": ["profile"],
  "(app)/proofs/page": ["claimTypes", "evidenceKinds", "outcomes", "proofs"],
  "(app)/rules/page": ["claimTypes", "evidenceKinds", "impact", "info", "outcomes"],
  "(app)/saved/page": ["saved"],
  "(app)/settings/[section]/page": ["claimTypes", "evidenceKinds", "outcomes", "settings", "setup"],
  "(app)/settings/page": ["claimTypes", "evidenceKinds", "outcomes", "settings", "setup"],
  "(app)/setup/page": ["claimTypes", "evidenceKinds", "outcomes", "setup"],
  "(app)/stores/[slug]/page": ["claimTypes", "evidenceKinds", "outcomes", "store"],
  "(app)/stores/page": ["claimTypes", "directory", "evidenceKinds", "outcomes"],
  "(app)/transparency/page": ["claimTypes", "evidenceKinds", "impact", "info", "outcomes"],
  "(bare)/checkout/page": ["checkout", "header", "tiers"],
  "(bare)/lab/page": ["demo", "header", "lab"],
  "(site)/page": [
    "claimTypes",
    "console",
    "evidenceKinds",
    "hero",
    "journey",
    "levels",
    "outcomes",
    "roles",
    "scanner",
  ],
  "(site)/c/[slug]/page": [
    "claimTypes",
    "evidenceKinds",
    "guide",
    "outcomes",
    "publicLinks",
    "shell",
  ],
  "(site)/delivery/page": ["claimTypes", "delivery", "evidenceKinds", "outcomes"],
  "(site)/o/[token]/page": [
    "claimTypes",
    "evidenceKinds",
    "guide",
    "outcomes",
    "publicLinks",
    "shell",
  ],
  "(site)/r/[number]/page": [
    "claimTypes",
    "evidenceKinds",
    "guide",
    "outcomes",
    "publicLinks",
    "shell",
  ],
  "(site)/sign-in/page": ["demo", "lab", "signin"],
  "(site)/sign-up/page": ["demo", "lab", "scanner", "signup"],
  "(site)/verify-email/page": [
    "claimTypes",
    "evidenceKinds",
    "guide",
    "outcomes",
    "publicLinks",
    "shell",
  ],
} as const satisfies Record<string, readonly string[]>;

export type WordsKey = keyof typeof WORDS;

export function ancestorsOf(key: string): string[] {
  if (key === "layout") return [];
  const dirs = key.split("/").slice(0, -1);
  const out = ["layout"];
  for (let i = 1; i <= dirs.length; i++) out.push([...dirs.slice(0, i), "layout"].join("/"));
  return out.filter((k) => k !== key);
}

export function namespacesWithin(key: string): string[] {
  const table = WORDS as Record<string, readonly string[]>;
  return [...new Set([key, ...ancestorsOf(key)].flatMap((k) => table[k] ?? []))].sort();
}

export function pickNamespaces(
  messages: AbstractIntlMessages,
  namespaces: readonly string[],
): AbstractIntlMessages {
  const picked: AbstractIntlMessages = {};
  for (const ns of namespaces) if (ns in messages) picked[ns] = messages[ns];
  return picked;
}
