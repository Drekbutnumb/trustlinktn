// SYNCED FROM frontend/src/features/dashboard-b/../setup/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The new-store page's lists and small rules (drawing start-desktop). Lists are data: adding a
 * tile, a link or a card is adding one item (its words live in messages/setup.json under the
 * same key). Rules here are pure functions, tested in `__tests__/data.test.ts`.
 */
import type { IconName } from "@/components/ui";
import { ROUTES, settingsHref } from "@/lib/routes";

import type { Labels, SetupStep, StoreReference, StoreSetup, StoreVerification } from "./api";
import type { NativeLimits } from "./types";

/* ---------- where the store stands ---------- */

/** The three stations: 1 verify, 2 prepare, 3 open. */
export type Stage = 1 | 2 | 3;

export function stageOf(store: StoreSetup): Stage {
  if (store.opened_at) return 3;
  return store.verification.state === "verified" ? 2 : 1;
}

/** The three stations of the line, in order, with the icon the red marker carries there. */
export const STATIONS = [
  { key: "verify", icon: "padlock" },
  { key: "prepare", icon: "wrench" },
  { key: "open", icon: "storefront" },
] as const satisfies readonly { key: string; icon: IconName }[];

/** The locked hero's three versions (drawing `tape`): waiting for the owner, a moderator, a refusal. */
export type HeroState = "locked" | "review" | "refused";

/** The last check found the page already verified by another account (drawing "refused"). */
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

/** The header chip next to the store's name. */
export type ChipState = "open" | "preparing" | "review" | "locked";

export function chipStateOf(store: StoreSetup): ChipState {
  const stage = stageOf(store);
  if (stage === 3) return "open";
  if (stage === 2) return "preparing";
  return store.verification.state === "review" ? "review" : "locked";
}

/** Chip colour per state: a token utility (drawing: green, blue, warn). */
export const CHIP_TONE: Record<ChipState, string> = {
  open: "text-green",
  preparing: "text-step-blue",
  review: "text-warn-text",
  locked: "text-warn-text",
};

/**
 * The three small steps of the hero, per version (drawing `tape.how`). `mark` is what the
 * numbered corner shows ("✓" for a step already done); the words are `hero.how.<key>.k / v`.
 */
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

/* ---------- before verification ---------- */

/**
 * The locked tiles, keyed by the action codes of `GET /me/store` `locked_actions` (a tile shows
 * only while the server lists its action as locked). Order = the drawing's.
 */
export const LOCKS = [
  { action: "add_product", icon: "tag" },
  { action: "receive_orders", icon: "orders" },
  { action: "publish_as_store", icon: "chat" },
  { action: "report_buyer", icon: "claims" },
  { action: "check_buyer", icon: "userCheck" },
  { action: "public_page", icon: "storefront" },
] as const satisfies readonly { action: string; icon: IconName }[];

/** "Ce que vous pouvez déjà faire": where each link goes. */
export const CANS = [
  { key: "market", icon: "tag", href: ROUTES.market },
  { key: "buy", icon: "orders", href: ROUTES.market },
  { key: "communities", icon: "users", href: ROUTES.communities },
  { key: "moderator", icon: "shieldPlain", href: settingsHref("tickets") },
] as const satisfies readonly { key: string; icon: IconName; href: string }[];

/** "Contacter un modérateur" of a refused verification. */
export const MODERATOR_HREF = settingsHref("tickets");

/* ---------- after verification ---------- */

/** "DÉVERROUILLÉ": the chips that pop in one after another once verified. */
export const UNLOCKS = ["products", "orders", "posts", "report", "check", "page"] as const;

/** Delay of the n-th unlocked chip (drawing: 0.15 s + 0.13 s each). */
export function unlockDelay(index: number): string {
  return `${(0.15 + index * 0.13).toFixed(2)}s`;
}

/** How many of the four steps are done (a skipped first product counts as done). */
export function doneCount(steps: readonly SetupStep[]): number {
  return steps.filter((step) => step.done).length;
}

/**
 * How far the shutter of the shop front is down, in %: closed before verification, 22 % up per
 * step done, up when open (drawing `front.shut`).
 */
export function shutterPercent(stage: Stage, done: number): number {
  if (stage === 3) return 0;
  if (stage === 1) return 100;
  return Math.max(0, 100 - done * 22);
}

/** The set-up's title words (`setupTitle.n0` ... `n4`). */
export function setupTitleKey(done: number): `n${0 | 1 | 2 | 3 | 4}` {
  const n = Math.min(4, Math.max(0, done)) as 0 | 1 | 2 | 3 | 4;
  return `n${n}`;
}

/* ---------- open ---------- */

/** "Et maintenant : votre première commande": the four cards, with the colour of each icon. */
export const NEXTS = [
  { key: "arrive", icon: "bell", tone: "var(--step-amber)" },
  { key: "ship", icon: "van", tone: "var(--step-blue)" },
  { key: "confirm", icon: "check", tone: "var(--step-mint)" },
  { key: "review", icon: "star", tone: "var(--stx)" },
] as const satisfies readonly { key: string; icon: IconName; tone: string }[];

/** The open screen's two other ways on. */
export const OPEN_LINKS = {
  // "Publier ma première annonce" (start-desktop): the communities feed, writing as the store
  firstPost: `${ROUTES.home}?feed=community&compose=store`,
  dashboard: ROUTES.dashboard,
} as const;

/* ---------- the store's look ---------- */

/** The tints a store can pick (`GET /reference/stores` `tints`); the first is the default. */
export const DEFAULT_TINT = "sable";

/**
 * The page's colour variables for a tint (drawing `--st` deep, `--stx` light on dark / deep on
 * light: the CSS module picks per theme). Unknown or empty tint = the default.
 */
export function tintVars(tint: string | null | undefined): Record<"--st" | "--st-light", string> {
  const code = tint && /^[a-z]+$/.test(tint) ? tint : DEFAULT_TINT;
  return { "--st": `var(--tint-${code}-deep)`, "--st-light": `var(--tint-${code})` };
}

/** The initials of the store (drawing `ini`): first letters of the first two words. */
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

/** A label in the page's language (falls back to French, the default locale). */
export function labelOf(labels: Labels | null | undefined, locale: string): string {
  if (!labels) return "";
  const byLocale = labels as Record<string, string | undefined>;
  return byLocale[locale] ?? labels.fr;
}

/** The public page's path inside the app from the backend's link (`…/stores/<slug>`), else null. */
export function pagePathOf(pageUrl: string | null | undefined): string | null {
  if (!pageUrl) return null;
  try {
    const path = new URL(pageUrl).pathname;
    return path.startsWith("/stores/") ? path : null;
  } catch {
    return null;
  }
}

/** The link as shown to share it: host + path, no scheme ("trustlink.tn/stores/chic-store"). */
export function shareLabelOf(pageUrl: string): string {
  return pageUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

/** The order cap of a store born here, from the store lists' limits (null when missing). */
export function nativeLimitsOf(reference: StoreReference): NativeLimits | null {
  const limits = reference.limits as Record<string, unknown>;
  const open = limits.native_open_orders_max;
  const finished = limits.native_finished_orders_to_unlock;
  return typeof open === "number" && typeof finished === "number" ? { open, finished } : null;
}
