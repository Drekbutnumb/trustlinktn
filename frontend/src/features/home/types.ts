import type { Segment } from "@/lib/masked-text";

export type HomeView = "disputes" | "communities";

export type FeedTab = "for_you" | "latest" | "open" | "resolved";

export type PlatformFilter = "all" | "facebook" | "instagram" | "tiktok" | "tayara" | "delivery";

export type PublicState = "unverified" | "final_review" | "verified";

export type CardStatus = "awaiting" | "unanswered" | "disputed" | "resolved" | "decided";

export interface CardProof {
  number: number;
  kindLabel: string;
  src: string | null;
  masked: boolean;
}

export interface FeedCard {
  caseNumber: string;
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
    logoUrl: string | null;
    coverUrl: string | null;
    tint: string | null;
  };
  state: PublicState;
  status: CardStatus;
  mine: "reporter" | "store" | null;
  claimant: { since: number | null; entries: number; proofs: number };
  respondent: { entries: number; proofs: number };
  title: Segment[];
  story: Segment[];
  proofs: CardProof[];
  reply: { at: string; proofs: number; text: Segment[] } | null;
  deadline: string | null;
  ending: {
    outcome: string;
    by: "both_parties" | "moderator" | "system";
    at: string | null;
  } | null;
}
