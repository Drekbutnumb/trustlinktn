import { toSegments } from "@/lib/masked-text";
import { scanReportHref, storeHref } from "@/lib/routes";

import type { ClaimDetail, PublicCard, PublicThread } from "./api";
import { initialsOf, platformName } from "./data";
import { pageKey, PDF_MIME } from "./rules";
import type {
  Block,
  Ending,
  Entry,
  EntryKind,
  OrderFacts,
  Proof,
  ProofFile,
  Proposal,
  PublicState,
  Segment,
  Side,
  StatusKey,
  SystemLine,
  Target,
  ThreadView,
  Turn,
  Viewer,
} from "./types";

export interface Labels {
  kind: (code: string) => string;
  type: (code: string) => string;
}

export { toSegments };

const plain = (text: string): Segment[] => (text ? [{ kind: "text", text }] : []);

export function fileOf(mime: string | null | undefined): ProofFile {
  if (!mime || mime.startsWith("image/")) return "image";
  return mime.startsWith("video/") ? "video" : "document";
}

export function pagesOf(
  ev: { id: string; mime: string; pages?: number | null },
  urls: Record<string, string>,
): string[] {
  if (ev.mime !== PDF_MIME || !urls[ev.id]) return [];
  const out = [urls[ev.id]!];
  for (let i = 1; i < (ev.pages ?? 0) && urls[pageKey(ev.id, i)]; i += 1) {
    out.push(urls[pageKey(ev.id, i)]!);
  }
  return out;
}

function statusOf(status: string, proofAsked: boolean): StatusKey {
  switch (status) {
    case "submitted":
      return proofAsked ? "proof" : "sent";
    case "awaiting_response":
      return "awaiting";
    case "unanswered":
      return "unanswered";
    case "resolved_by_agreement":
      return "resolved";
    case "closed_by_moderation":
    case "removed_by_moderation":
      return "decided";
    default:
      return "disputed";
  }
}

const ENTRY_KIND: Record<string, EntryKind> = {
  opening: "claim",
  claim: "claim",
  reply: "reply",
  response: "reply",
  rebuttal: "reply",
  ajout: "addition",
  correction: "addition",
  review: "addition",
};

function withTurnRules(entries: Entry[]): Block[] {
  const out: Block[] = [];
  let current = 0;
  for (const entry of entries) {
    if (entry.turn > current) {
      current = entry.turn;
      out.push({ type: "rule", label: "turn", turn: current });
    }
    out.push({ type: "entry", entry });
  }
  return out;
}

function placeProposal(blocks: Block[], proposal: Proposal | null): Block[] {
  if (!proposal) return blocks;
  const i = blocks.findIndex((b) => b.type === "entry" && b.entry.at > proposal.at);
  const block: Block = { type: "proposal", proposal };
  return i < 0 ? [...blocks, block] : [...blocks.slice(0, i), block, ...blocks.slice(i)];
}

function systemLines(lines: (SystemLine | null)[]): Block[] {
  return lines.filter((l): l is SystemLine => l !== null).map((line) => ({ type: "system", line }));
}

function publishedLine(state: PublicState, at: string | null): SystemLine | null {
  if (state === "unverified")
    return { id: "published", at, key: "publishedUnverified", tone: "warn" };
  if (state === "final_review") return { id: "published", at, key: "publishedFinal", tone: "warn" };
  return null;
}

function passedLine(status: string, deadline: string | null): SystemLine | null {
  return status === "unanswered"
    ? { id: "passed", at: deadline, key: "deadlinePassed", tone: "warn" }
    : null;
}

function assemble(entries: Entry[], proposal: Proposal | null, lines: (SystemLine | null)[]) {
  const thread = placeProposal(withTurnRules(entries), proposal);
  const cut = thread.findIndex((b) => !(b.type === "entry" && b.entry.turn === 0));
  const opening = cut < 0 ? thread : thread.slice(0, cut);
  const shown = opening.length ? lines.filter((l) => l?.key !== "filed") : lines;
  const rule: Block = { type: "rule", label: "check" };
  return [...opening, rule, ...systemLines(shown), ...(cut < 0 ? [] : thread.slice(cut))];
}

function counts(blocks: Block[]) {
  let entries = 0;
  let proofs = 0;
  for (const b of blocks) {
    if (b.type === "entry") {
      entries += 1;
      proofs += b.entry.proofs.length;
    }
  }
  return { entries, proofs };
}

function linkText(url: string): string {
  return url
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/$/, "");
}

export function claimOrderFacts(order: ClaimDetail["order"] | undefined): OrderFacts | null {
  if (!order) return null;
  return {
    reference: order.reference,
    orderedOn: order.created_at,
    deliveredOn: null,
    cod: order.source === "market",
    total: order.total,
    currency: order.currency,
  };
}

export function targetOf(respondent: PublicThread["respondent"]): Target {
  return {
    kind: respondent.kind,
    name: respondent.name,
    initials: initialsOf(respondent.name),
    platform: platformName(respondent.platform),
    href: respondent.slug ? storeHref(respondent.slug) : null,
    verified: respondent.owner_verified,
    link: respondent.url ? linkText(respondent.url) : null,
    reportHref: respondent.url ? scanReportHref(respondent.url) : null,
  };
}

export function fromClaim(
  detail: ClaimDetail,
  ctx: {
    labels: Labels;
    proofUrls: Record<string, string>;
    target: Target | null;
    order?: OrderFacts | null;
    claimantSince?: number | null;
  },
): ThreadView {
  const viewer: Viewer =
    detail.viewer_role === "claimant"
      ? "reporter"
      : detail.viewer_role === "respondent"
        ? "store"
        : "public";
  const storeReports = detail.reporter_role === "store" || detail.direction === "seller_to_buyer";
  const sideOfRole = (role: string): Side =>
    (role === "claimant") !== storeReports ? "buyer" : "seller";
  const state: PublicState = detail.public_state ?? "private";
  const hidden = detail.content_hidden;

  let number = 0;
  const entries: Entry[] = hidden
    ? []
    : detail.entries
        .filter((e) => e.status === "visible" && e.role !== "moderator")
        .map((e) => {
          const kind = ENTRY_KIND[e.slot ?? e.entry_type] ?? "reply";
          const proofs: Proof[] = e.evidence.map((ev) => {
            number += 1;
            const src = ctx.proofUrls[ev.id] ?? null;
            const afterReview = viewer === "store" && !ev.viewable;
            const pages = pagesOf(ev, ctx.proofUrls);
            return {
              number,
              kindLabel: ctx.labels.kind(ev.kind),
              src,
              awaitingMask: false,
              masked: afterReview && src !== null,
              file: pages.length ? "image" : fileOf(ev.mime),
              afterReview,
              pages,
            };
          });
          return {
            id: e.id,
            side: sideOfRole(e.role),
            kind,
            turn: e.turn ?? (kind === "claim" ? 0 : 1),
            at: e.created_at,
            title: kind === "claim" ? plain(detail.title) : null,
            text: plain(e.text),
            proofs,
          };
        });

  const res = detail.open_resolution;
  const proposal: Proposal | null = res
    ? {
        id: res.id,
        by: sideOfRole(res.proposed_role),
        outcome: res.outcome,
        at: res.created_at,
        canAnswer: res.can_answer,
        state: "open",
      }
    : null;

  const asked = detail.more_evidence_request;
  const blocks: Block[] = assemble(entries, proposal, [
    { id: "filed", at: detail.created_at, key: "filed", tone: "neutral" },
    asked
      ? {
          id: "asked",
          at: asked.requested_at,
          key: "evidenceRequested",
          tone: "moderator",
          ...(asked.note?.trim() ? { quote: asked.note.trim() } : {}),
        }
      : null,
    publishedLine(state, null),
    state === "verified" ? { id: "approved", at: null, key: "approved", tone: "ok" } : null,
    passedLine(detail.status, detail.response_deadline),
  ]);

  const status = statusOf(detail.status, asked !== null);
  const t = detail.turn;
  const turn: Turn | null =
    t.state === "closed" && !(t.can_write && t.late_reply)
      ? null
      : {
          awaited: t.holder ? sideOfRole(t.holder) : null,
          until: t.deadline,
          canWrite: t.can_write,
          canAdd: t.can_add,
          late: t.late_reply,
          limit: t.state === "limit_reached",
        };

  return {
    claimId: detail.id,
    caseNumber: detail.case_number ?? null,
    viewer,
    reporterSide: sideOfRole("claimant"),
    state,
    status,
    typeLabel: detail.type ? ctx.labels.type(detail.type) : null,
    typeCode: detail.type ?? null,
    title: hidden ? [] : plain(detail.title),
    amount: detail.amount,
    currency: detail.currency,
    incidentDate: detail.incident_date,
    createdAt: detail.created_at,
    target: detail.target
      ? {
          kind: detail.target.kind,
          name: detail.target.name,
          initials: initialsOf(detail.target.name),
          platform: platformName(detail.target.platform),
          href: detail.target.slug ? storeHref(detail.target.slug) : null,
          verified: detail.target.owner_verified,
          link: ctx.target?.link ?? null,
          reportHref: ctx.target?.reportHref ?? null,
        }
      : ctx.target,
    order: ctx.order ?? claimOrderFacts(detail.order),
    claimantSince: ctx.claimantSince ?? null,
    timeline: hidden
      ? []
      : (detail.timeline ?? []).map((e) => ({ at: e.at, text: plain(e.event), withheld: false })),
    blocks,
    turn,
    ending: endingOf(detail, status, viewer),
    canPropose: detail.can_propose_resolution,
    counts: counts(blocks),
  };
}

function endingOf(detail: ClaimDetail, status: StatusKey, viewer: Viewer): Ending | null {
  if (status !== "resolved" && status !== "decided") return null;
  const party = viewer === "reporter" || viewer === "store";
  const until = detail.appeal_until ?? null;
  return {
    kind: status,
    outcome: detail.outcome ?? "other",
    reason: status === "decided" ? detail.outcome_reason : null,
    at: detail.outcome_set_at,
    appealUntil: until,
    canAppeal: status === "decided" && party && until !== null && Date.parse(until) > Date.now(),
    appealed: detail.appealed ?? false,
  };
}

export function fromPublic(
  thread: PublicThread,
  ctx: { labels: Labels; proofUrl: (n: number) => string },
): ThreadView {
  const files = new Map(thread.files.map((f) => [f.number, f]));
  const side = (s: "claimant" | "respondent"): Side => (s === "claimant" ? "buyer" : "seller");

  let turn = 0;
  const entries: Entry[] = thread.entries.map((e) => {
    const kind = ENTRY_KIND[e.kind] ?? "reply";
    if (kind === "reply") turn += 1;
    return {
      id: `p${e.number}`,
      side: side(e.side),
      kind,
      turn: kind === "claim" ? 0 : Math.max(turn, 1),
      at: e.at,
      title: kind === "claim" ? toSegments(thread.title) : null,
      text: toSegments(e.text),
      proofs: e.proofs.map((n) => {
        const file = files.get(n);
        const shown = file?.status === "masked";
        return {
          number: n,
          kindLabel: ctx.labels.kind(file?.kind ?? "other"),
          src: shown ? (file?.url ?? ctx.proofUrl(n)) : null,
          awaitingMask: file?.status === "awaiting_masking",
          masked: shown,
          file: "image",
          afterReview: false,
        };
      }),
    };
  });

  const state = thread.public_state;
  const proposal: Proposal | null = thread.open_proposal
    ? {
        id: "proposal",
        by: side(thread.open_proposal.proposed_by),
        outcome: thread.open_proposal.outcome,
        at: thread.open_proposal.at,
        canAnswer: false,
        state: "open",
      }
    : null;
  const blocks: Block[] = assemble(entries, proposal, [
    { id: "filed", at: thread.filed_at, key: "filed", tone: "neutral" },
    thread.checks.length
      ? {
          id: "checks",
          at: thread.published_at,
          key: "checksPassed",
          values: { n: thread.checks.length },
          tone: "ok",
          checks: thread.checks.map((c) => ({ code: c.code, proofs: c.proofs })),
        }
      : null,
    publishedLine(state, thread.published_at),
    state === "verified"
      ? { id: "approved", at: thread.verified_at, key: "approved", tone: "ok" }
      : null,
    passedLine(thread.status, thread.response_deadline),
  ]);

  const status = statusOf(thread.status, false);
  const outcome = thread.outcome;
  const order = thread.order;

  return {
    claimId: thread.claim_id,
    caseNumber: thread.case_number,
    viewer: thread.viewer_role,
    state,
    status,
    typeLabel: thread.type ? ctx.labels.type(thread.type) : null,
    typeCode: thread.type ?? null,
    title: toSegments(thread.title),
    amount: thread.amount,
    currency: thread.currency,
    incidentDate: thread.incident_date,
    createdAt: thread.filed_at,
    target: targetOf(thread.respondent),
    order: order
      ? {
          reference: order.reference,
          orderedOn: order.ordered_on,
          deliveredOn: order.delivered_on,
          cod: order.payment_method === "cod",
        }
      : null,
    claimantSince: thread.claimant.member_since,
    timeline: (thread.timeline ?? []).map((e) => ({
      at: e.at,
      text: toSegments(e.text),
      withheld: e.text.withheld || !e.text.text,
    })),
    blocks,
    turn: thread.turn_holder
      ? {
          awaited: side(thread.turn_holder),
          until: thread.turn_deadline ?? null,
          canWrite: false,
          canAdd: false,
          late: false,
          limit: false,
        }
      : null,
    ending:
      outcome && (status === "resolved" || status === "decided")
        ? {
            kind: status,
            outcome: outcome.code,
            reason: outcome.reason ? toSegments(outcome.reason).map(segText).join("") : null,
            at: outcome.at,
            appealUntil: null,
            canAppeal: false,
            appealed: false,
          }
        : null,
    canPropose: false,
    counts: counts(blocks),
  };
}

const segText = (s: Segment) => (s.kind === "text" ? s.text : "•••");

export function otherOf(card: PublicCard): {
  caseNumber: string;
  title: string;
  status: StatusKey;
  at: string;
} {
  return {
    caseNumber: card.case_number,
    title: toSegments(card.title).map(segText).join(""),
    status: statusOf(card.status, false),
    at: card.activity_at,
  };
}
