import type { IconName } from "@/components/ui";
import { ROUTES } from "@/lib/routes";

import type { CardStatus, FeedTab, PlatformFilter, PublicState } from "./types";

export const FEED_TABS: readonly FeedTab[] = ["for_you", "latest", "open", "resolved"];

export const PLATFORMS: readonly PlatformFilter[] = [
  "all",
  "facebook",
  "instagram",
  "tiktok",
  "tayara",
  "delivery",
];

export const CLAIM_KINDS: readonly {
  key: "store" | "number" | "company" | "buyer";
  icon: IconName;
  href: string;
  storeOnly?: boolean;
}[] = [
  { key: "store", icon: "storefront", href: `${ROUTES.newClaim}?about=store` },
  { key: "number", icon: "phone", href: `${ROUTES.newClaim}?about=number` },
  { key: "company", icon: "van", href: `${ROUTES.newClaim}?about=company` },
  { key: "buyer", icon: "userCheck", href: `${ROUTES.newClaim}?about=buyer`, storeOnly: true },
];

export const STATE_LOOK: Record<
  PublicState,
  { icon: IconName; border: "ok" | "warn" | "dashed"; text: string }
> = {
  verified: { icon: "verify", border: "ok", text: "text-green" },
  final_review: { icon: "sparkles", border: "warn", text: "text-warn-text" },
  unverified: { icon: "clock", border: "dashed", text: "text-muted" },
};

export const EDGE: Record<CardStatus, string> = {
  awaiting: "var(--muted)",
  unanswered: "var(--amber)",
  disputed: "var(--blue)",
  resolved: "var(--green)",
  decided: "var(--blue)",
};

export const STEPS = ["filed", "verified", "answer", "reply", "outcome"] as const;

export function stepOf(status: CardStatus, answered: boolean): number {
  if (status === "resolved" || status === "decided") return 5;
  if (status === "disputed") return 4;
  return answered ? 3 : 2;
}

export const COMMUNITY_TABS = ["for_you", "latest", "unanswered", "shared", "following"] as const;

export const QUICK_STARTS = ["store", "size", "delay"] as const;

export const COMPOSE_MODES: readonly {
  key: "question" | "discussion" | "store" | "dispute";
  kind: string;
  storeOnly?: boolean;
}[] = [
  { key: "question", kind: "question" },
  { key: "discussion", kind: "discussion" },
  { key: "store", kind: "store_post", storeOnly: true },
  { key: "dispute", kind: "shared_dispute" },
];
export type ComposeMode = (typeof COMPOSE_MODES)[number]["key"];

export const POST_LANGUAGES = ["fr", "ar", "derja", "en"] as const;

export const QUALITY = [
  {
    key: "title",
    ok: (title: string, _body: string, _photos: number) => title.trim().length >= 12,
  },
  {
    key: "details",
    ok: (_title: string, body: string, _photos: number) => body.trim().length >= 60,
  },
  { key: "photo", ok: (_title: string, _body: string, photos: number) => photos > 0 },
] as const;

export const SIMILAR_MIN_WORDS = 4;

export const FEED_REASONS = [
  "not_interested",
  "your_post",
  "follow_community",
  "follow_store",
  "interest_community",
  "less_from_community",
  "interest_store",
  "personalization_off",
  "popular_in_community",
  "new_in_community",
  "unanswered_question",
  "verified_store_post",
  "trending",
] as const;
export type FeedReasonCode = (typeof FEED_REASONS)[number];

export const FEED_PAGE = 12;
