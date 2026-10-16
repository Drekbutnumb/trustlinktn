// SYNCED FROM frontend/src/features/guide/data.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * "Premiers pas": the guide a new account gets (docs/contracts/guide.md). One list of steps for
 * every kind of account, read by the website and the phone app (shared by `pnpm sync`): a step
 * is one part of a real page, lit up, with two lines about it. Adding a step is adding one item
 * here, its words in messages/guide.json and `data-guide="<anchor>"` on the part it points at
 * (`useGuideAnchor("<anchor>")` in the app).
 *
 * Pure: no browser, no React. The server says which track the account is on (`GET /me/guide`).
 */
import type { IconName } from "@/components/ui/icons";

/** The guide's key on the server (`user_guides.guide`). */
export const GUIDE_KEY = "start";

/**
 * Who the guide talks to (computed by the server from the account):
 * - `buyer`: a buyer's account (and staff, opened from the menu only);
 * - `store_pending`: a store account not verified yet (a buyer's rights until then);
 * - `store`: a verified store (its page elsewhere, or born on TrustLinkTN).
 */
export type GuideTrack = "buyer" | "store_pending" | "store";

/** A store's kind: `social` (its page elsewhere, tag "Vérifiée"), `native` (born here). */
export type StoreKind = "social" | "native";

export interface GuideContext {
  track: GuideTrack;
  storeKind: StoreKind | null;
  /** The store's own public page (`/stores/<slug>`), when it has one. */
  storeSlug: string | null;
}

export type ChapterKey = "essentials" | "shop" | "community" | "dashboard" | "account";

export interface GuideChapter {
  key: ChapterKey;
  icon: IconName;
}

/** The chapters in their order; "essentials" first, the others are "Pour aller plus loin". */
export const CHAPTERS: readonly GuideChapter[] = [
  { key: "essentials", icon: "shieldCheck" },
  { key: "shop", icon: "bag" },
  { key: "dashboard", icon: "storefront" },
  { key: "community", icon: "users" },
  { key: "account", icon: "sliders" },
];

export interface GuideStep {
  /** The step's key (its words: `guide.steps.<key>`), unique. */
  key: string;
  chapter: ChapterKey;
  /** The tracks that see it. */
  tracks: readonly GuideTrack[];
  /** Only for these kinds of store (none: every kind). */
  kinds?: readonly StoreKind[];
  /** The page, locale-free; `{storeSlug}` is the store's own page (skipped when it has none). */
  path: string;
  /** The phone app's path when it differs (its tabs: `/claim` is "Réclamer"). */
  appPath?: string;
  /** `data-guide` on the website, `useGuideAnchor()` in the app. */
  anchor: string;
}

const BUYERS: readonly GuideTrack[] = ["buyer", "store_pending"];
const STORES: readonly GuideTrack[] = ["store"];
const EVERYONE: readonly GuideTrack[] = ["buyer", "store_pending", "store"];

/** Every step, in the order they are shown inside their chapter. */
export const STEPS: readonly GuideStep[] = [
  // ---- L'essentiel: a store not verified yet starts with its verification ----
  {
    key: "verifyStore",
    chapter: "essentials",
    tracks: ["store_pending"],
    path: "/setup",
    anchor: "setup-verify",
  },
  { key: "check", chapter: "essentials", tracks: BUYERS, path: "/check", anchor: "check-box" },
  { key: "feed", chapter: "essentials", tracks: BUYERS, path: "/home", anchor: "feed" },
  { key: "states", chapter: "essentials", tracks: BUYERS, path: "/home", anchor: "states" },
  {
    key: "claim",
    chapter: "essentials",
    tracks: BUYERS,
    path: "/disputes/new",
    appPath: "/claim",
    anchor: "claim-window",
  },
  { key: "proofs", chapter: "essentials", tracks: BUYERS, path: "/proofs", anchor: "proofs" },
  {
    key: "privacy",
    chapter: "essentials",
    tracks: BUYERS,
    path: "/settings/privacy",
    anchor: "privacy",
  },
  // ---- L'essentiel of a verified store ----
  { key: "today", chapter: "essentials", tracks: STORES, path: "/dashboard", anchor: "today" },
  {
    key: "board",
    chapter: "essentials",
    tracks: STORES,
    path: "/dashboard/orders",
    anchor: "board",
  },
  {
    key: "answer",
    chapter: "essentials",
    tracks: STORES,
    path: "/disputes",
    anchor: "disputes-mine",
  },
  {
    key: "facts",
    chapter: "essentials",
    tracks: STORES,
    path: "/stores/{storeSlug}",
    anchor: "facts-record",
  },
  {
    key: "buyerCheck",
    chapter: "essentials",
    tracks: STORES,
    path: "/check",
    anchor: "check-box",
  },
  {
    key: "linkPages",
    chapter: "essentials",
    tracks: STORES,
    kinds: ["native"],
    path: "/settings/shop",
    anchor: "store-accounts",
  },
  // ---- Acheter / vendre ----
  { key: "market", chapter: "shop", tracks: BUYERS, path: "/market", anchor: "market" },
  { key: "orders", chapter: "shop", tracks: BUYERS, path: "/orders", anchor: "orders" },
  {
    key: "products",
    chapter: "shop",
    tracks: STORES,
    path: "/dashboard/products",
    anchor: "products",
  },
  {
    key: "packing",
    chapter: "shop",
    tracks: STORES,
    path: "/proofs",
    anchor: "proofs",
  },
  { key: "messages", chapter: "shop", tracks: EVERYONE, path: "/messages", anchor: "messages" },
  // ---- Ma boutique ----
  {
    key: "reputation",
    chapter: "dashboard",
    tracks: STORES,
    path: "/dashboard/reputation",
    anchor: "reputation",
  },
  {
    key: "delivery",
    chapter: "dashboard",
    tracks: STORES,
    path: "/dashboard/delivery",
    anchor: "delivery",
  },
  {
    key: "analysis",
    chapter: "dashboard",
    tracks: STORES,
    path: "/dashboard/analysis",
    anchor: "analysis",
  },
  {
    key: "reportBuyer",
    chapter: "dashboard",
    tracks: STORES,
    path: "/disputes/new",
    appPath: "/claim",
    anchor: "claim-window",
  },
  // ---- Communautés ----
  {
    key: "communities",
    chapter: "community",
    tracks: EVERYONE,
    path: "/communities",
    anchor: "communities",
  },
  { key: "saved", chapter: "community", tracks: BUYERS, path: "/saved", anchor: "saved" },
  // ---- Votre compte ----
  {
    key: "otherPages",
    chapter: "account",
    tracks: STORES,
    kinds: ["social"],
    path: "/settings/shop",
    anchor: "store-accounts",
  },
  {
    key: "notifications",
    chapter: "account",
    tracks: EVERYONE,
    path: "/settings/notifications",
    anchor: "notifications",
  },
  { key: "help", chapter: "account", tracks: EVERYONE, path: "/settings/help", anchor: "help" },
];

/** A step needs the store's page: skipped while the store has none. */
const SLUG = "{storeSlug}";

function visible(step: GuideStep, ctx: GuideContext): boolean {
  if (!step.tracks.includes(ctx.track)) return false;
  if (step.kinds && (ctx.storeKind === null || !step.kinds.includes(ctx.storeKind))) return false;
  if (step.path.includes(SLUG) && !ctx.storeSlug) return false;
  return true;
}

/** The steps this account sees, in their order (chapter by chapter). */
export function stepsFor(ctx: GuideContext): GuideStep[] {
  const order = new Map(CHAPTERS.map((c, i) => [c.key, i]));
  return STEPS.filter((s) => visible(s, ctx)).sort(
    (a, b) => (order.get(a.chapter) ?? 0) - (order.get(b.chapter) ?? 0),
  );
}

/** One chapter's steps for this account (empty: the chapter is not offered). */
export function chapterSteps(ctx: GuideContext, chapter: ChapterKey): GuideStep[] {
  return stepsFor(ctx).filter((s) => s.chapter === chapter);
}

/** The chapters this account is offered (with at least one step), "essentials" first. */
export function chaptersFor(ctx: GuideContext): GuideChapter[] {
  const steps = stepsFor(ctx);
  return CHAPTERS.filter((c) => steps.some((s) => s.chapter === c.key));
}

/** Minutes a chapter takes (shown as "3 min"): about 25 seconds a step, at least 1. */
export function chapterMinutes(steps: number): number {
  return Math.max(1, Math.round((steps * 25) / 60));
}

/** The page of a step: the app's own path when it has one; `null` when it cannot be built. */
export function stepPath(
  step: GuideStep,
  ctx: GuideContext,
  platform: "web" | "app" = "web",
): string | null {
  const path = platform === "app" && step.appPath ? step.appPath : step.path;
  if (!path.includes(SLUG)) return path;
  return ctx.storeSlug ? path.replace(SLUG, encodeURIComponent(ctx.storeSlug)) : null;
}

/** Where a chapter goes from `key` (`null`: the chapter is over, or no such step). */
export function nextStep(steps: readonly GuideStep[], key: string | null): GuideStep | null {
  if (key === null) return steps[0] ?? null;
  const i = steps.findIndex((s) => s.key === key);
  return i === -1 ? (steps[0] ?? null) : (steps[i + 1] ?? null);
}

export function previousStep(steps: readonly GuideStep[], key: string): GuideStep | null {
  const i = steps.findIndex((s) => s.key === key);
  return i > 0 ? (steps[i - 1] ?? null) : null;
}

/** "3 sur 6": the step's place (1-based) in its chapter and the chapter's length. */
export function positionOf(steps: readonly GuideStep[], key: string): { n: number; total: number } {
  const i = steps.findIndex((s) => s.key === key);
  return { n: i === -1 ? 1 : i + 1, total: steps.length };
}

/** The next chapter not done yet ("Pour aller plus loin" offers it first), else `null`. */
export function nextChapter(ctx: GuideContext, done: readonly string[]): ChapterKey | null {
  return chaptersFor(ctx).find((c) => !done.includes(c.key))?.key ?? null;
}

/**
 * The guide's state on the server (`GET /me/guide`): what the window shows when it opens by
 * itself (`openReason`): `first` the welcome, `later` the welcome again ("Plus tard" in an
 * earlier sign-in), `resume` "Reprendre · étape n sur N", `track_changed` the store's chapter
 * once its store is verified.
 */
export type GuideStatus = "new" | "active" | "later" | "dismissed" | "finished";
export type GuideOpenReason = "first" | "later" | "resume" | "track_changed";

/** The actions the client sends (`PUT /me/guide`). */
export type GuideAction =
  "start" | "step" | "chapter_done" | "later" | "dismiss" | "finish" | "restart";

/** How long the page settles before the guide looks for the part it lights up (ms). */
export const GUIDE_SETTLE_MS = 250;
/** How long it waits for that part (a page still loading); then the step shows without it. */
export const GUIDE_ANCHOR_WAIT_MS = 3000;
/** Room around the lit part, in px. */
export const GUIDE_SPOTLIGHT_PAD = 8;
