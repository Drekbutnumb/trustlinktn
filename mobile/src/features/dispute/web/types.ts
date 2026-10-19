// SYNCED FROM frontend/src/features/dispute/types.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The dispute thread page's own model (drawing dispute-desktop). The page never reads the API
 * shapes directly: `adapters/` turn the parties' thread (`GET /claims/{id}`) and the public thread
 * (`GET /public/disputes/{case}`) into this, so the components don't know where data came from.
 */

/** Who reads (drawing prop `viewer`). */
import type { Segment } from "@/lib/masked-text";

export type Viewer = "reporter" | "store" | "public" | "guest";

/** The public state of a dispute (hard rules); `private` = not public yet. */
export type PublicState = "private" | "unverified" | "final_review" | "verified";

/** Where the dispute stands (drawing `STATUS`). */
export type StatusKey =
  "sent" | "proof" | "awaiting" | "unanswered" | "disputed" | "resolved" | "decided";

/** Which side speaks: the buyer (reporter) or the store / company (reported). */
export type Side = "buyer" | "seller";

/** A piece of text: plain, or a span the public never sees (shared: `@/lib/masked-text`). */
export type { Segment } from "@/lib/masked-text";

/** One proof of an entry, numbered in thread order (P1, P2…). */
export interface Proof {
  number: number;
  /** "Capture d'écran", "Reçu"… (the evidence kind's words). */
  kindLabel: string;
  /** The parties' original (signed URL from the evidence view), or the public masked copy. */
  src: string | null;
  /** For the public: the masked copy isn't confirmed by a moderator yet. */
  awaitingMask: boolean;
  /** Something sensitive was masked in this copy. */
  masked: boolean;
  /** What the file is: a picture is drawn, a PDF or a video shows as a file to open. */
  file: ProofFile;
  afterReview: boolean;
}

export type ProofFile = "image" | "document" | "video";

export type EntryKind = "claim" | "reply" | "addition";

/** A party's entry on the thread. */
export interface Entry {
  id: string;
  side: Side;
  kind: EntryKind;
  turn: number;
  at: string;
  /** The claim's own title (only on the first entry). */
  title: Segment[] | null;
  text: Segment[];
  proofs: Proof[];
}

/** A small line on the thread: checks passed, a moderator's step, a deadline… */
export interface SystemLine {
  id: string;
  at: string | null;
  /** Message key under `dispute.system.*` and its values. */
  key: string;
  values?: Record<string, string | number>;
  tone: "neutral" | "ok" | "warn" | "moderator";
  /** The automatic checks that passed (code, proof numbers), on the checks line. */
  checks?: { code: string; proofs: number[] }[];
}

/** A settlement proposal: its own block (no text, no proof). */
export interface Proposal {
  id: string;
  by: Side;
  outcome: string;
  at: string;
  /** The reader may accept or refuse it (`open_resolution.can_answer`). */
  canAnswer: boolean;
  state: "open" | "accepted" | "declined";
}

export type Block =
  | { type: "rule"; label: "check" | "turn" | "end"; turn?: number }
  | { type: "system"; line: SystemLine }
  | { type: "entry"; entry: Entry }
  | { type: "proposal"; proposal: Proposal };

/** How the dispute ended (one block closes the thread). */
export interface Ending {
  kind: "resolved" | "decided";
  outcome: string;
  /** A moderator's written reason (decided). */
  reason: string | null;
  at: string | null;
  /** Until when an appeal is possible (decided), and whether the reader may appeal. */
  appealUntil: string | null;
  canAppeal: boolean;
  /** The reader already appealed (another moderator reviews it). */
  appealed: boolean;
}

/** Whose turn it is and what the reader may write now (thread rules, THR-1/2). */
export interface Turn {
  awaited: Side | null;
  until: string | null;
  canWrite: boolean;
  canAdd: boolean;
  /** Writing now is a late answer: it reopens a dispute closed as unanswered. */
  late: boolean;
  /** Both sides used their turns: a moderator decides. */
  limit: boolean;
}

/** The reported store (or delivery company), public. */
export interface Target {
  kind: "store" | "company";
  name: string;
  initials: string;
  platform: string | null;
  href: string | null;
  verified: boolean;
  /** Its page elsewhere as written under the name ("instagram.com/chic.store.demo"). */
  link: string | null;
  /** "Rapport de la boutique": the scan report of that page. */
  reportHref: string | null;
}

/** One dated step of the reporter's storyline ("Le déroulé"), read-only, masked for the public. */
export interface StoryEvent {
  /** ISO date-time to the minute ("2026-09-01T10:02"). */
  at: string;
  text: Segment[];
  /** The public never reads it: it used a label word (facts only). */
  withheld: boolean;
}

/** An entry read in the reader's language ("Traduire"): null text = nothing could be read. */
export interface Translation {
  text: string | null;
  /** Without an AI key: the Derja / Arabizi word list's plain reading, not a translation. */
  simple: boolean;
}

/** The order behind the dispute, when it was placed here (Marché). */
export interface OrderFacts {
  reference: string;
  orderedOn: string;
  deliveredOn: string | null;
  /** Paid at delivery (cash on delivery). */
  cod: boolean;
}

export interface ThreadView {
  /** The parties' claim id (null when read through the public view only). */
  claimId: string | null;
  caseNumber: string | null;
  viewer: Viewer;
  /**
   * The side of the one who filed: the buyer side, or the seller side when a store filed it (against
   * a delivery company or a buyer). Unset = the buyer side.
   */
  reporterSide?: Side;
  state: PublicState;
  status: StatusKey;
  typeLabel: string | null;
  /** The claim type's code (lookup `claim_types`), null = not classified yet. */
  typeCode?: string | null;
  title: Segment[];
  amount: string | null;
  currency: string;
  incidentDate: string;
  createdAt: string;
  target: Target | null;
  /** The order behind it, if any (its facts replace type / amount / date under the title). */
  order: OrderFacts | null;
  /** The year the buyer's account was created ("membre depuis 2025"). */
  claimantSince: number | null;
  /** The reporter's dated storyline, shown in the claim's entry (empty: none was given). */
  timeline?: StoryEvent[];
  blocks: Block[];
  turn: Turn | null;
  ending: Ending | null;
  /** The reader may propose a settlement. */
  canPropose: boolean;
  /** Counts for the folded card and the key ("12 éléments · 6 preuves"). */
  counts: { entries: number; proofs: number };
}
