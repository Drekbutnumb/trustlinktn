import type { Segment } from "@/lib/masked-text";

export type Viewer = "reporter" | "store" | "public" | "guest";

export type PublicState = "private" | "unverified" | "final_review" | "verified";

export type StatusKey =
  "sent" | "proof" | "awaiting" | "unanswered" | "disputed" | "resolved" | "decided";

export type Side = "buyer" | "seller";

export type { Segment } from "@/lib/masked-text";

export interface Proof {
  number: number;
  kindLabel: string;
  src: string | null;
  awaitingMask: boolean;
  masked: boolean;
  file: ProofFile;
  afterReview: boolean;
  pages?: string[];
}

export type ProofFile = "image" | "document" | "video";

export type EntryKind = "claim" | "reply" | "addition";

export interface Entry {
  id: string;
  side: Side;
  kind: EntryKind;
  turn: number;
  at: string;
  title: Segment[] | null;
  text: Segment[];
  proofs: Proof[];
}

export interface SystemLine {
  id: string;
  at: string | null;
  key: string;
  values?: Record<string, string | number>;
  tone: "neutral" | "ok" | "warn" | "moderator";
  checks?: { code: string; proofs: number[] }[];
  quote?: string;
}

export interface Proposal {
  id: string;
  by: Side;
  outcome: string;
  at: string;
  canAnswer: boolean;
  state: "open" | "accepted" | "declined";
}

export type Block =
  | { type: "rule"; label: "check" | "turn" | "end"; turn?: number }
  | { type: "system"; line: SystemLine }
  | { type: "entry"; entry: Entry }
  | { type: "proposal"; proposal: Proposal };

export interface Ending {
  kind: "resolved" | "decided";
  outcome: string;
  reason: string | null;
  at: string | null;
  appealUntil: string | null;
  canAppeal: boolean;
  appealed: boolean;
}

export interface Turn {
  awaited: Side | null;
  until: string | null;
  canWrite: boolean;
  canAdd: boolean;
  late: boolean;
  limit: boolean;
}

export interface Target {
  kind: "store" | "company";
  name: string;
  initials: string;
  platform: string | null;
  href: string | null;
  verified: boolean;
  link: string | null;
  reportHref: string | null;
}

export interface StoryEvent {
  at: string;
  text: Segment[];
  withheld: boolean;
}

export interface Translation {
  text: string | null;
  simple: boolean;
}

export interface OrderFacts {
  reference: string;
  orderedOn: string;
  deliveredOn: string | null;
  cod: boolean;
  total?: string | null;
  currency?: string | null;
}

export interface ThreadView {
  claimId: string | null;
  caseNumber: string | null;
  viewer: Viewer;
  reporterSide?: Side;
  state: PublicState;
  status: StatusKey;
  typeLabel: string | null;
  typeCode?: string | null;
  title: Segment[];
  amount: string | null;
  currency: string;
  incidentDate: string;
  createdAt: string;
  target: Target | null;
  order: OrderFacts | null;
  claimantSince: number | null;
  timeline?: StoryEvent[];
  blocks: Block[];
  turn: Turn | null;
  ending: Ending | null;
  canPropose: boolean;
  counts: { entries: number; proofs: number };
}
