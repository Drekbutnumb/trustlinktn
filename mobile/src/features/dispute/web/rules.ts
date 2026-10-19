// SYNCED FROM frontend/src/features/dispute/rules.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The dispute page's small rules, pure (tested in `__tests__/rules.test.ts`): text from masked
 * segments, counts per side, what the band says about time, the links the page offers.
 */
import { ROUTES } from "@/lib/routes";

import { DELIVERY_PROBLEM_TYPES } from "./data";
import type { Entry, Proof, Proposal, Segment, Side, ThreadView } from "./types";

/**
 * "Dans une communauté": the home's community composer, opened on this public dispute (its card
 * is embedded in the post and stays live). Only a public dispute has a case number to share.
 */
export function communityShareHref(caseNumber: string): string {
  return `${ROUTES.home}?feed=community&share_dispute=${encodeURIComponent(caseNumber)}`;
}

/**
 * "Signaler la société de livraison": the claim window about a delivery company, linked to this
 * dispute (`related`), for a party of a dispute against a store about a parcel on its way
 * (`DELIVERY_PROBLEM_TYPES`). Null when not offered: not a party, the public view, a dispute
 * already about a company, another kind of problem, or no claim id.
 */
export function deliveryReportHref(view: ThreadView, asPublic: boolean): string | null {
  const party = view.viewer === "reporter" || view.viewer === "store";
  if (!party || asPublic || !view.claimId || view.target?.kind === "company") return null;
  if (!view.typeCode || !DELIVERY_PROBLEM_TYPES.includes(view.typeCode)) return null;
  return `${ROUTES.newClaim}?about=company&related=${encodeURIComponent(view.claimId)}`;
}

/**
 * What "Traduire" sends for an entry: the claim's title and its text, as the reader sees them (a
 * masked part stays "•••": the public text never leaves masked parts in clear).
 */
export function translatableText(entry: Pick<Entry, "title" | "text">): string {
  return [entry.title ? segmentsText(entry.title, "•••") : "", segmentsText(entry.text, "•••")]
    .map((part) => part.trim())
    .filter(Boolean)
    .join("\n\n");
}

/** A text as one string; a masked span becomes the given word ("•••"). */
export function segmentsText(segments: Segment[], mask: string): string {
  return segments.map((s) => (s.kind === "text" ? s.text : mask)).join("");
}

export interface SideStat {
  entries: number;
  proofs: number;
  /** When the side last wrote (ISO), null if never. */
  last: string | null;
}

/** Entries and proofs per side, and when anything last moved on the thread. */
export function sideStats(view: Pick<ThreadView, "blocks">): {
  buyer: SideStat;
  seller: SideStat;
  lastEvent: string | null;
} {
  const out = {
    buyer: { entries: 0, proofs: 0, last: null as string | null },
    seller: { entries: 0, proofs: 0, last: null as string | null },
    lastEvent: null as string | null,
  };
  const later = (a: string | null, b: string | null) => (!a ? b : !b ? a : a > b ? a : b);
  for (const block of view.blocks) {
    if (block.type === "entry") {
      const side = out[block.entry.side];
      side.entries += 1;
      side.proofs += block.entry.proofs.length;
      side.last = later(side.last, block.entry.at);
      out.lastEvent = later(out.lastEvent, block.entry.at);
    } else if (block.type === "system") {
      out.lastEvent = later(out.lastEvent, block.line.at);
    } else if (block.type === "proposal") {
      out.lastEvent = later(out.lastEvent, block.proposal.at);
    }
  }
  return out;
}

/** What the band says about time: a message key under `dispute.deadline.*` and its values. */
export type DeadlineKey =
  | "privateReporter"
  | "privateStore"
  | "privatePublic"
  | "resolved"
  | "decided"
  | "decidedAppeal"
  | "passed"
  | "yourAnswer"
  | "yourReply"
  | "answerAwaited"
  | "replyAwaited";

export type DeadlineLine = { key: DeadlineKey; values?: Record<string, string | number> } | null;

/**
 * The band's time line, from the reader's place (drawing `deadlineText`): not public yet, closed,
 * whose turn and until when, or the deadline that passed.
 */
export function deadlineOf(view: ThreadView, now: number): DeadlineLine {
  const party = view.viewer === "reporter" || view.viewer === "store";
  if (view.state === "private") {
    if (view.viewer === "reporter") return { key: "privateReporter" };
    return { key: view.viewer === "store" ? "privateStore" : "privatePublic" };
  }
  if (view.ending) {
    if (view.ending.kind === "resolved")
      return { key: "resolved", values: { date: view.ending.at ?? "" } };
    return view.ending.appealUntil
      ? {
          key: "decidedAppeal",
          values: { date: view.ending.at ?? "", until: view.ending.appealUntil },
        }
      : { key: "decided", values: { date: view.ending.at ?? "" } };
  }
  const turn = view.turn;
  if (!turn?.awaited || !turn.until) return null;
  // the reader's side: a store that filed sits on the seller side (adapters' sideOfRole)
  const reporterSide = view.reporterSide ?? "buyer";
  const respondentSide = reporterSide === "buyer" ? "seller" : "buyer";
  const mineSide =
    view.viewer === "reporter" ? reporterSide : view.viewer === "store" ? respondentSide : null;
  if (new Date(turn.until).getTime() <= now) return { key: "passed", values: { date: turn.until } };
  if (party && mineSide === turn.awaited) {
    return {
      key: turn.awaited === "seller" ? "yourAnswer" : "yourReply",
      values: { until: turn.until },
    };
  }
  return {
    key: turn.awaited === "seller" ? "answerAwaited" : "replyAwaited",
    values: { until: turn.until },
  };
}

/** Every proof of the thread in order, with who gave it and when (the viewer's P1…Pn). */
export function flatProofs(
  view: Pick<ThreadView, "blocks">,
): { proof: Proof; side: Side; at: string }[] {
  const out: { proof: Proof; side: Side; at: string }[] = [];
  for (const block of view.blocks) {
    if (block.type !== "entry") continue;
    for (const proof of block.entry.proofs) {
      out.push({ proof, side: block.entry.side, at: block.entry.at });
    }
  }
  return out;
}

export function maskedCopyOpens(ev: {
  viewable: boolean;
  shared_with_other_party: boolean;
  mime: string;
}): boolean {
  return !ev.viewable && ev.shared_with_other_party && ev.mime.startsWith("image/");
}

export function originalsWaitForReview(view: Pick<ThreadView, "state">): boolean {
  return view.state === "unverified" || view.state === "final_review";
}

/** Whole days between two ISO dates (at least 1: a dispute settled the same day took a day). */
export function daysBetween(from: string, to: string): number {
  const ms = Date.parse(to) - Date.parse(from);
  return Number.isFinite(ms) ? Math.max(1, Math.ceil(ms / 86_400_000)) : 1;
}

/** How many turns the thread had (its `TOUR n` lines). */
export function turnsOf(view: Pick<ThreadView, "blocks">): number {
  return view.blocks.filter((b) => b.type === "rule" && b.label === "turn").length;
}

/** The thread card's footer fact: a message key under `dispute.fact.*`. */
export type FactKey =
  | "hidden"
  | "private"
  | "proofRequested"
  | "resolved"
  | "decided"
  | "proposal"
  | "unanswered"
  | "finalReview"
  | "unverified"
  | "verified";

/** The one fact the footer states about where the dispute stands (drawing `fact`). */
export function factOf(view: ThreadView): FactKey {
  if (view.state === "private") {
    if (view.viewer !== "reporter") return "hidden";
    return view.status === "proof" ? "proofRequested" : "private";
  }
  if (view.ending) return view.ending.kind;
  if (view.blocks.some((b) => b.type === "proposal" && b.proposal.state === "open")) {
    return "proposal";
  }
  if (view.status === "unanswered") return "unanswered";
  if (view.state === "final_review") return "finalReview";
  return view.state;
}

/** The folded card's next-step body: a message key under `dispute.next.*`. */
export type NextTextKey =
  | "hiddenStore"
  | "hiddenPublic"
  | "filed"
  | "proofAsked"
  | "proposalMine"
  | "deal"
  | "unansweredStore"
  | "unansweredReporter"
  | "yourAnswer"
  | "yourReply"
  | "answerAwaited"
  | "replyAwaited"
  | "limit"
  | "ending";

/** What comes next for this reader, before words and clicks are attached (drawing `nx`). */
export interface NextPlan {
  key: "hidden" | "deal" | "yours" | "waiting" | "waitingModerator" | "ending";
  text: NextTextKey;
  cta: "reply" | "answer" | "proof" | "add" | "appeal" | null;
  tone: "muted" | "red" | "warn" | "ending";
  icon: "padlock" | "deal" | "clock" | "check" | "scale";
  /** The deadline the text names (ISO), if any. */
  until: string | null;
  /** The proposal to answer or that waits (its outcome code). */
  outcome: string | null;
}

/** The reader's side on the thread (null: not a party, or a party looking at the public view). */
export function sideOf(
  view: Pick<ThreadView, "viewer" | "reporterSide">,
  asPublic: boolean,
): Side | null {
  if (asPublic) return null;
  // The real sides: a store that filed (about a buyer, or a delivery report) is the seller side.
  const reporter = view.reporterSide ?? "buyer";
  const respondent = reporter === "buyer" ? "seller" : "buyer";
  return view.viewer === "reporter" ? reporter : view.viewer === "store" ? respondent : null;
}

/** What comes next for the reader (folded card, composer, band): pure, from the thread's model. */
export function nextPlan(view: ThreadView, asPublic: boolean): NextPlan {
  const side = sideOf(view, asPublic);
  const turn = view.turn;
  const until = turn?.until ?? null;
  const plan = (p: Partial<NextPlan> & Pick<NextPlan, "key" | "text">): NextPlan => ({
    cta: null,
    tone: "muted",
    icon: "clock",
    until: null,
    outcome: null,
    ...p,
  });

  if (view.state === "private" && view.viewer !== "reporter") {
    return plan({
      key: "hidden",
      text: view.viewer === "store" ? "hiddenStore" : "hiddenPublic",
      icon: "padlock",
    });
  }
  if (view.ending) {
    const appeal =
      side !== null &&
      view.ending.kind === "decided" &&
      view.ending.canAppeal &&
      !view.ending.appealed;
    return plan({
      key: "ending",
      text: "ending",
      tone: "ending",
      icon: view.ending.kind === "resolved" ? "check" : "scale",
      cta: appeal ? "appeal" : null,
    });
  }
  let open: Proposal | null = null;
  for (const b of view.blocks) {
    if (b.type === "proposal" && b.proposal.state === "open") open = b.proposal;
  }
  if (open && side && open.by !== side && open.canAnswer) {
    return plan({ key: "deal", text: "deal", tone: "warn", icon: "deal", outcome: open.outcome });
  }
  if (view.state === "private") {
    return view.status === "proof" && turn?.canWrite
      ? plan({ key: "yours", text: "proofAsked", tone: "red", cta: "proof" })
      : plan({ key: "waitingModerator", text: "filed" });
  }
  const add = side !== null && turn?.canAdd ? ("add" as const) : null;
  if (open && side && open.by === side) {
    return plan({ key: "waiting", text: "proposalMine", outcome: open.outcome, cta: add });
  }
  if (turn?.limit) return plan({ key: "waitingModerator", text: "limit", cta: add });
  if (side && turn?.canWrite) {
    if (turn.late)
      return plan({ key: "yours", text: "unansweredStore", tone: "red", cta: "answer" });
    return side === "seller"
      ? plan({ key: "yours", text: "yourAnswer", tone: "red", cta: "answer", until })
      : plan({ key: "yours", text: "yourReply", tone: "red", cta: "reply", until });
  }
  if (view.status === "unanswered")
    return plan({ key: "waiting", text: "unansweredReporter", cta: add });
  return turn?.awaited === "buyer"
    ? plan({ key: "waiting", text: "replyAwaited", until, cta: add })
    : plan({ key: "waiting", text: "answerAwaited", until, cta: add });
}
