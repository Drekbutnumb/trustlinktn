// SYNCED FROM frontend/src/features/home/adapters.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * API → the home's model. Pure: the screen gives the words it needs (`CardLabels`), so these are
 * tested without a server.
 */
import { toSegments } from "@/lib/masked-text";
import { scanReportHref, storeHref } from "@/lib/routes";

import type { DisputeCard } from "./api";
import type { CardStatus, FeedCard, PublicState } from "./types";

export interface CardLabels {
  kind: (code: string) => string;
  type: (code: string) => string;
}

const STATUS: Record<string, CardStatus> = {
  awaiting_response: "awaiting",
  unanswered: "unanswered",
  disputed: "disputed",
  resolved_by_agreement: "resolved",
  closed_by_moderation: "decided",
};

/** "Chic Store" → "CS" (two letters, the way the drawing marks a store). */
export function initialsOf(name: string): string {
  const words = name
    .replace(/[^\p{L}\p{N} ]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? "?").slice(0, 2);
  return letters.toUpperCase();
}

const PLATFORM_NAMES: Record<string, string> = {
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  tayara: "Tayara",
};

export function platformName(code: string | null): string | null {
  if (!code) return null;
  return PLATFORM_NAMES[code.toLowerCase()] ?? code.charAt(0).toUpperCase() + code.slice(1);
}

function linkText(url: string): string {
  return url
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/$/, "");
}

/** One feed card. `proofUrl(case, n)`: the masked copy's address. */
export function cardOf(
  card: DisputeCard,
  labels: CardLabels,
  proofUrl: (caseNumber: string, n: number) => string,
): FeedCard {
  const r = card.respondent;
  const status = STATUS[card.status] ?? "disputed";
  return {
    caseNumber: card.case_number,
    at: card.activity_at,
    filedAt: card.filed_at,
    typeLabel: card.type ? labels.type(card.type) : null,
    amount: card.amount,
    currency: card.currency,
    target: {
      kind: r.kind,
      name: r.name,
      initials: initialsOf(r.name),
      platform: platformName(r.platform),
      link: r.url ? linkText(r.url) : r.handle,
      href: r.slug ? storeHref(r.slug) : r.url ? scanReportHref(r.url) : null,
      profileId: r.profile_id,
      verified: r.owner_verified,
    },
    state: card.public_state as PublicState,
    status,
    mine: card.mine ?? null,
    claimant: {
      since: card.claimant.member_since,
      entries: card.claimant_side.entries,
      proofs: card.claimant_side.proofs,
    },
    respondent: { entries: card.respondent_side.entries, proofs: card.respondent_side.proofs },
    title: toSegments(card.title),
    story: toSegments(card.story),
    proofs: card.proofs.map((p) => ({
      number: p.number,
      kindLabel: labels.kind(p.kind),
      src: p.status === "masked" ? (p.url ?? proofUrl(card.case_number, p.number)) : null,
      masked: p.status === "masked",
    })),
    reply: card.reply
      ? { at: card.reply.at, proofs: card.reply.proofs, text: toSegments(card.reply.text) }
      : null,
    deadline: card.response_deadline,
    ending:
      card.outcome && (status === "resolved" || status === "decided")
        ? {
            outcome: card.outcome.code,
            by: card.outcome.set_by as "both_parties" | "moderator" | "system",
            at: card.outcome.at,
          }
        : null,
  };
}
