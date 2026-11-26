import { ROUTES } from "@/lib/routes";

import { DELIVERY_PROBLEM_TYPES } from "./data";
import type { Entry, Proof, Proposal, Segment, Side, ThreadView } from "./types";

export function communityShareHref(caseNumber: string): string {
  return `${ROUTES.home}?feed=community&share_dispute=${encodeURIComponent(caseNumber)}`;
}

export function deliveryReportHref(view: ThreadView, asPublic: boolean): string | null {
  const party = view.viewer === "reporter" || view.viewer === "store";
  if (!party || asPublic || !view.claimId || view.target?.kind === "company") return null;
  if (!view.typeCode || !DELIVERY_PROBLEM_TYPES.includes(view.typeCode)) return null;
  return `${ROUTES.newClaim}?about=company&related=${encodeURIComponent(view.claimId)}`;
}

export function translatableText(entry: Pick<Entry, "title" | "text">): string {
  return [entry.title ? segmentsText(entry.title, "•••") : "", segmentsText(entry.text, "•••")]
    .map((part) => part.trim())
    .filter(Boolean)
    .join("\n\n");
}

export function segmentsText(segments: Segment[], mask: string): string {
  return segments.map((s) => (s.kind === "text" ? s.text : mask)).join("");
}

export interface SideStat {
  entries: number;
  proofs: number;
  last: string | null;
}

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

export function deadlineOf(view: ThreadView, now: number): DeadlineLine {
  const party = view.viewer === "reporter" || view.viewer === "store";
  if (view.state === "private" && !(view.viewer === "reporter" && view.ending)) {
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

export function daysBetween(from: string, to: string): number {
  const ms = Date.parse(to) - Date.parse(from);
  return Number.isFinite(ms) ? Math.max(1, Math.ceil(ms / 86_400_000)) : 1;
}

export function turnsOf(view: Pick<ThreadView, "blocks">): number {
  return view.blocks.filter((b) => b.type === "rule" && b.label === "turn").length;
}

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

export function factOf(view: ThreadView): FactKey {
  if (view.state === "private") {
    if (view.viewer !== "reporter") return "hidden";
    if (view.ending) return view.ending.kind;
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

export interface NextPlan {
  key: "hidden" | "deal" | "yours" | "waiting" | "waitingModerator" | "ending";
  text: NextTextKey;
  cta: "reply" | "answer" | "proof" | "add" | "appeal" | null;
  tone: "muted" | "red" | "warn" | "ending";
  icon: "padlock" | "deal" | "clock" | "check" | "scale";
  until: string | null;
  outcome: string | null;
}

export function sideOf(
  view: Pick<ThreadView, "viewer" | "reporterSide">,
  asPublic: boolean,
): Side | null {
  if (asPublic) return null;
  const reporter = view.reporterSide ?? "buyer";
  const respondent = reporter === "buyer" ? "seller" : "buyer";
  return view.viewer === "reporter" ? reporter : view.viewer === "store" ? respondent : null;
}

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

export const PDF_MIME = "application/pdf";

export function pageKey(id: string, page: number): string {
  return page ? `${id}#${page}` : id;
}

export function proofRequests(ev: {
  id: string;
  mime: string;
  viewable: boolean;
  pages?: number | null;
}): { id: string; key: string; variant?: "redacted" | "page"; page?: number }[] {
  if (ev.mime === PDF_MIME && ev.viewable && (ev.pages ?? 0) > 0) {
    return Array.from({ length: ev.pages ?? 0 }, (_, page) => ({
      id: ev.id,
      key: pageKey(ev.id, page),
      variant: "page" as const,
      page,
    }));
  }
  return [{ id: ev.id, key: ev.id, variant: ev.viewable ? undefined : "redacted" }];
}

export function entryTypeFor(
  kind: "reply" | "add" | "proof",
  allowed: readonly string[] | null | undefined,
): string {
  const list = allowed ?? [];
  if (kind === "add") return "correction";
  const own = list.find((x) => x !== "correction");
  if (own) return own;
  return list.includes("correction") ? "correction" : "response";
}

export type StateKey = ThreadView["state"] | "private_decided";

export function stateKeyOf(view: Pick<ThreadView, "state" | "ending" | "viewer">): StateKey {
  return view.state === "private" && view.ending && view.viewer === "reporter"
    ? "private_decided"
    : view.state;
}
