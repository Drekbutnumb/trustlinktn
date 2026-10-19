import type { IconName } from "@/components/ui/icons";

export const GUIDE_KEY = "start";

export type GuideTrack = "buyer" | "store_pending" | "store";

export type StoreKind = "social" | "native";

export interface GuideContext {
  track: GuideTrack;
  storeKind: StoreKind | null;
  storeSlug: string | null;
}

export type ChapterKey = "essentials" | "shop" | "community" | "dashboard" | "account";

export interface GuideChapter {
  key: ChapterKey;
  icon: IconName;
}

export const CHAPTERS: readonly GuideChapter[] = [
  { key: "essentials", icon: "shieldCheck" },
  { key: "shop", icon: "bag" },
  { key: "dashboard", icon: "storefront" },
  { key: "community", icon: "users" },
  { key: "account", icon: "sliders" },
];

export interface GuideStep {
  key: string;
  chapter: ChapterKey;
  tracks: readonly GuideTrack[];
  kinds?: readonly StoreKind[];
  path: string;
  appPath?: string;
  anchor: string;
}

const BUYERS: readonly GuideTrack[] = ["buyer", "store_pending"];
const STORES: readonly GuideTrack[] = ["store"];
const EVERYONE: readonly GuideTrack[] = ["buyer", "store_pending", "store"];

export const STEPS: readonly GuideStep[] = [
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
  {
    key: "communities",
    chapter: "community",
    tracks: EVERYONE,
    path: "/communities",
    anchor: "communities",
  },
  { key: "saved", chapter: "community", tracks: BUYERS, path: "/saved", anchor: "saved" },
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

const SLUG = "{storeSlug}";

function visible(step: GuideStep, ctx: GuideContext): boolean {
  if (!step.tracks.includes(ctx.track)) return false;
  if (step.kinds && (ctx.storeKind === null || !step.kinds.includes(ctx.storeKind))) return false;
  if (step.path.includes(SLUG) && !ctx.storeSlug) return false;
  return true;
}

export function stepsFor(ctx: GuideContext): GuideStep[] {
  const order = new Map(CHAPTERS.map((c, i) => [c.key, i]));
  return STEPS.filter((s) => visible(s, ctx)).sort(
    (a, b) => (order.get(a.chapter) ?? 0) - (order.get(b.chapter) ?? 0),
  );
}

export function chapterSteps(ctx: GuideContext, chapter: ChapterKey): GuideStep[] {
  return stepsFor(ctx).filter((s) => s.chapter === chapter);
}

export function chaptersFor(ctx: GuideContext): GuideChapter[] {
  const steps = stepsFor(ctx);
  return CHAPTERS.filter((c) => steps.some((s) => s.chapter === c.key));
}

export function chapterMinutes(steps: number): number {
  return Math.max(1, Math.round((steps * 25) / 60));
}

export function stepPath(
  step: GuideStep,
  ctx: GuideContext,
  platform: "web" | "app" = "web",
): string | null {
  const path = platform === "app" && step.appPath ? step.appPath : step.path;
  if (!path.includes(SLUG)) return path;
  return ctx.storeSlug ? path.replace(SLUG, encodeURIComponent(ctx.storeSlug)) : null;
}

export function nextStep(steps: readonly GuideStep[], key: string | null): GuideStep | null {
  if (key === null) return steps[0] ?? null;
  const i = steps.findIndex((s) => s.key === key);
  return i === -1 ? (steps[0] ?? null) : (steps[i + 1] ?? null);
}

export function previousStep(steps: readonly GuideStep[], key: string): GuideStep | null {
  const i = steps.findIndex((s) => s.key === key);
  return i > 0 ? (steps[i - 1] ?? null) : null;
}

export function positionOf(steps: readonly GuideStep[], key: string): { n: number; total: number } {
  const i = steps.findIndex((s) => s.key === key);
  return { n: i === -1 ? 1 : i + 1, total: steps.length };
}

export function nextChapter(ctx: GuideContext, done: readonly string[]): ChapterKey | null {
  return chaptersFor(ctx).find((c) => !done.includes(c.key))?.key ?? null;
}

export type GuideStatus = "new" | "active" | "later" | "dismissed" | "finished";
export type GuideOpenReason = "first" | "later" | "resume" | "track_changed";

export type GuideAction =
  "start" | "step" | "chapter_done" | "later" | "dismiss" | "finish" | "restart";

export const GUIDE_SETTLE_MS = 250;
export const GUIDE_ANCHOR_WAIT_MS = 3000;
export const GUIDE_SPOTLIGHT_PAD = 8;
