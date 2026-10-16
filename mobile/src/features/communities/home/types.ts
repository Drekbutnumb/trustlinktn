// SYNCED FROM frontend/src/features/communities/../home/types.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The home page's own model (drawing home-desktop). `adapters.ts` turns the API shapes into it, so
 * the components never read the API directly.
 */
import type { Segment } from "@/lib/masked-text";

/** The home's views (drawing prop `feed`); the Marché comes with the catalogue (CAT-6). */
export type HomeView = "disputes" | "communities";

/** The disputes feed's tabs, as the API names them. */
export type FeedTab = "for_you" | "latest" | "open" | "resolved";

/** Platform filter: a platform code, the delivery companies, or everything. */
export type PlatformFilter = "all" | "facebook" | "instagram" | "tiktok" | "tayara" | "delivery";

/** The public state of a dispute (it describes the evidence). */
export type PublicState = "unverified" | "final_review" | "verified";

/** Where a dispute stands (its card's edge colour and its "now" line). */
export type CardStatus = "awaiting" | "unanswered" | "disputed" | "resolved" | "decided";

export interface CardProof {
  number: number;
  kindLabel: string;
  /** The masked copy (null: waiting for a moderator's masking, or not an image). */
  src: string | null;
  masked: boolean;
}

/** One public dispute in the feed. */
export interface FeedCard {
  caseNumber: string;
  /** Last move (the feed is sorted by it, and grouped by its day). */
  at: string;
  filedAt: string;
  typeLabel: string | null;
  amount: string | null;
  currency: string;
  target: {
    kind: "store" | "company";
    name: string;
    initials: string;
    platform: string | null;
    link: string | null;
    href: string | null;
    profileId: string | null;
    verified: boolean;
  };
  state: PublicState;
  status: CardStatus;
  /** The reader is a party: "reporter" (their claim) or "store" (their store); null otherwise. */
  mine: "reporter" | "store" | null;
  claimant: { since: number | null; entries: number; proofs: number };
  respondent: { entries: number; proofs: number };
  title: Segment[];
  story: Segment[];
  proofs: CardProof[];
  /** The other voice: the first words of the store's answer (null: no answer yet). */
  reply: { at: string; proofs: number; text: Segment[] } | null;
  /** Until when the store may answer (first turn). */
  deadline: string | null;
  /** How it ended (a finished dispute shows this instead of its steps). */
  ending: {
    outcome: string;
    by: "both_parties" | "moderator" | "system";
    at: string | null;
  } | null;
}
