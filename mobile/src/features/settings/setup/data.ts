import type { IconName } from "@/components/ui";
import { ROUTES, settingsHref } from "@/lib/routes";

import type { Labels, SetupStep, StoreReference, StoreSetup, StoreVerification } from "./api";
import type { NativeLimits } from "./types";

export type Stage = 1 | 2 | 3;

export function stageOf(store: StoreSetup): Stage {
  if (store.opened_at) return 3;
  return store.verification.state === "verified" ? 2 : 1;
}

export const STATIONS = [
  { key: "verify", icon: "padlock" },
  { key: "prepare", icon: "wrench" },
  { key: "open", icon: "storefront" },
] as const satisfies readonly { key: string; icon: IconName }[];

export type HeroState = "locked" | "review" | "refused";

export function isTakenPage(verification: StoreVerification): boolean {
  return verification.last_check_result === "store_already_verified";
}

export function heroStateOf(verification: StoreVerification): HeroState {
  if (verification.state === "review") return "review";
  if (verification.state === "refused" || isTakenPage(verification)) return "refused";
  return "locked";
}

export function isPageReview(verification: StoreVerification): boolean {
  return verification.state === "review" && verification.method === "bio_code";
}

export type ChipState = "open" | "preparing" | "review" | "locked";

export function chipStateOf(store: StoreSetup): ChipState {
  const stage = stageOf(store);
  if (stage === 3) return "open";
  if (stage === 2) return "preparing";
  return store.verification.state === "review" ? "review" : "locked";
}

export const CHIP_TONE: Record<ChipState, string> = {
  open: "text-green",
  preparing: "text-step-blue",
  review: "text-warn-text",
  locked: "text-warn-text",
};

export type HowKey =
  | "copy"
  | "publish"
  | "scan"
  | "open"
  | "type"
  | "badge"
  | "imported"
  | "found"
  | "looks"
  | "answer"
  | "other"
  | "yours"
  | "together";

export const HOW: Record<
  "page" | "here" | "review" | "reviewPage" | "refused",
  readonly { key: HowKey; mark: string }[]
> = {
  page: [
    { key: "copy", mark: "1" },
    { key: "publish", mark: "2" },
    { key: "scan", mark: "3" },
  ],
  here: [
    { key: "open", mark: "1" },
    { key: "type", mark: "2" },
    { key: "badge", mark: "3" },
  ],
  review: [
    { key: "imported", mark: "✓" },
    { key: "looks", mark: "2" },
    { key: "answer", mark: "3" },
  ],
  reviewPage: [
    { key: "found", mark: "✓" },
    { key: "looks", mark: "2" },
    { key: "answer", mark: "3" },
  ],
  refused: [
    { key: "other", mark: "1" },
    { key: "yours", mark: "2" },
    { key: "together", mark: "3" },
  ],
};

export const LOCKS = [
  { action: "add_product", icon: "tag" },
  { action: "receive_orders", icon: "orders" },
  { action: "publish_as_store", icon: "chat" },
  { action: "report_buyer", icon: "claims" },
  { action: "check_buyer", icon: "userCheck" },
  { action: "public_page", icon: "storefront" },
] as const satisfies readonly { action: string; icon: IconName }[];

export const CANS = [
  { key: "market", icon: "tag", href: ROUTES.market },
  { key: "buy", icon: "orders", href: ROUTES.market },
  { key: "communities", icon: "users", href: ROUTES.communities },
  { key: "moderator", icon: "shieldPlain", href: settingsHref("tickets") },
] as const satisfies readonly { key: string; icon: IconName; href: string }[];

export const MODERATOR_HREF = settingsHref("tickets");

export const UNLOCKS = ["products", "orders", "posts", "report", "check", "page"] as const;

export function unlockDelay(index: number): string {
  return `${(0.15 + index * 0.13).toFixed(2)}s`;
}

export function doneCount(steps: readonly SetupStep[]): number {
  return steps.filter((step) => step.done).length;
}

export function shutterPercent(stage: Stage, done: number): number {
  if (stage === 3) return 0;
  if (stage === 1) return 100;
  return Math.max(0, 100 - done * 22);
}

export function setupTitleKey(done: number): `n${0 | 1 | 2 | 3 | 4}` {
  const n = Math.min(4, Math.max(0, done)) as 0 | 1 | 2 | 3 | 4;
  return `n${n}`;
}

export const NEXTS = [
  { key: "arrive", icon: "bell", tone: "var(--step-amber)" },
  { key: "ship", icon: "van", tone: "var(--step-blue)" },
  { key: "confirm", icon: "check", tone: "var(--step-mint)" },
  { key: "review", icon: "star", tone: "var(--stx)" },
] as const satisfies readonly { key: string; icon: IconName; tone: string }[];

export const OPEN_LINKS = {
  firstPost: `${ROUTES.home}?feed=community&compose=store`,
  dashboard: ROUTES.dashboard,
} as const;

export const DEFAULT_TINT = "sable";

export function tintVars(tint: string | null | undefined): Record<"--st" | "--st-light", string> {
  const code = tint && /^[a-z]+$/.test(tint) ? tint : DEFAULT_TINT;
  return { "--st": `var(--tint-${code}-deep)`, "--st-light": `var(--tint-${code})` };
}

export function initialsOf(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => [...word][0] ?? "")
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function labelOf(labels: Labels | null | undefined, locale: string): string {
  if (!labels) return "";
  const byLocale = labels as Record<string, string | undefined>;
  return byLocale[locale] ?? labels.fr;
}

export function pagePathOf(pageUrl: string | null | undefined): string | null {
  if (!pageUrl) return null;
  try {
    const path = new URL(pageUrl).pathname;
    return path.startsWith("/stores/") ? path : null;
  } catch {
    return null;
  }
}

export function shareLabelOf(pageUrl: string): string {
  return pageUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

export function nativeLimitsOf(reference: StoreReference): NativeLimits | null {
  const limits = reference.limits as Record<string, unknown>;
  const open = limits.native_open_orders_max;
  const finished = limits.native_finished_orders_to_unlock;
  return typeof open === "number" && typeof finished === "number" ? { open, finished } : null;
}
