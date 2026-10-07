/**
 * The moderator's home reads the queues of every section, the platform's numbers and the
 * platform watcher: typed calls only (`@/lib/api`), one loader per queue of `QUEUES` (data.ts).
 * Each loader turns a queue into a `QueueSummary`: how many wait, the oldest first, small counts.
 * Nothing is computed that the API did not return; a full page says "at least" (`more`).
 */
import { api, unwrap } from "@/lib/api";
import type { components } from "@/lib/api";
import { disputeHref, moderationHref, postHref, productHref, storeHref } from "@/lib/routes";

import {
  factsOf,
  headOf,
  itemHref,
  type MyStage,
  MY_STAGES,
  platformName,
  type QueueId,
  type QueueSummary,
  targetText,
  type WaitingItem,
} from "./data";

type S = components["schemas"];
export type Stats = S["StatsOut"];
export type Timeseries = S["TimeseriesOut"];
export type Briefing = S["BriefingOut"];
export type WatcherAlert = S["WatcherAlertOut"];
type QueueItem = S["QueueItemOut"];
type TicketRow = S["StaffTicketRowOut"];

/** The biggest page each list allows (a full page means "at least that many"). */
const LIMIT = { claims: 200, evidence: 200, photos: 100, market: 100, watcher: 200 } as const;

/* ---------------------------------------------------------------- platform numbers */

export const getStats = (_: true, signal: AbortSignal) =>
  unwrap(api.GET("/api/v1/admin/stats", { signal }));

export const getTimeseries = (days: number, signal: AbortSignal) =>
  unwrap(api.GET("/api/v1/admin/stats/timeseries", { params: { query: { days } }, signal }));

export const getBriefing = (_: true, signal: AbortSignal) =>
  unwrap(api.GET("/api/v1/ai/admin/briefing", { signal }));

/** The open watcher alerts, newest first (a page of `limit`). */
export const getOpenAlerts = (limit: number, signal: AbortSignal) =>
  unwrap(
    api.GET("/api/v1/ai/admin/watcher", { params: { query: { status: "open", limit } }, signal }),
  );

/* ---------------------------------------------------------------- claims */

function claimsAt(stage: MyStage, mine: boolean, signal: AbortSignal) {
  return unwrap(
    api.GET("/api/v1/moderation/claims", {
      params: { query: { stage, mine, limit: LIMIT.claims } },
      signal,
    }),
  );
}

/** When a claim started waiting in its stage (the queue's own order). */
function claimSince(q: QueueItem, stage: MyStage): string {
  if (stage === "evidence_requested") return q.more_evidence_requested_at ?? q.claim.created_at;
  if (stage === "final_review") return q.fast_track.fast_tracked_at ?? q.claim.created_at;
  return q.claim.created_at;
}

/** "Instagram · @shop" (the platform left out when none was given), else the link. */
function storeTitle(store: { platform: string; handle: string | null; url: string }): string {
  if (!store.handle) return store.url;
  return [platformName(store.platform), `@${store.handle}`].filter(Boolean).join(" · ");
}

export function claimItem(q: QueueItem, stage: MyStage): WaitingItem {
  const c = q.claim;
  const amount = c.amount ? `${c.amount} ${c.currency}` : "";
  return {
    id: c.id,
    at: claimSince(q, stage),
    title: c.title,
    sub: [platformName(c.platform), amount].filter(Boolean).join(" · ") || null,
    ref: c.case_number ?? null,
    href: moderationHref("claims", c.id),
    links: c.visibility === "public" ? [{ key: "publicDispute", href: disputeHref(c.id) }] : [],
  };
}

function claimQueue(stage: MyStage) {
  return async (signal: AbortSignal): Promise<QueueSummary> => {
    const items = await claimsAt(stage, false, signal);
    const other = items.filter((q) => q.assigned && !q.assigned_to_me).length;
    return {
      count: items.length,
      more: items.length >= LIMIT.claims,
      head: headOf(items.map((q) => claimItem(q, stage))),
      facts: factsOf([
        { key: "assignedOther", n: other },
        {
          key: "labelWords",
          n: items.filter((q) => q.label_words_found.length).length,
          tone: "warn",
        },
        { key: "reused", n: items.filter((q) => q.reused_evidence > 0).length, tone: "warn" },
        { key: "unprocessed", n: items.filter((q) => q.unprocessed_evidence > 0).length },
        { key: "aiChecks", n: items.filter((q) => q.ai_failed_checks.length).length },
      ]),
    };
  };
}

/* ---------------------------------------------------------------- the other queues */

async function evidenceQueue(signal: AbortSignal): Promise<QueueSummary> {
  const items = await unwrap(
    api.GET("/api/v1/moderation/evidence/to-review", {
      params: { query: { limit: LIMIT.evidence } },
      signal,
    }),
  );
  return {
    count: items.length,
    more: items.length >= LIMIT.evidence,
    head: headOf(
      items.map((e) => ({
        id: e.evidence.id,
        at: e.evidence.uploaded_at ?? "",
        title: e.evidence.kind,
        titleKind: "evidence",
        sub: { msg: "evidenceFrom", values: { role: e.entry_role, boxes: e.suggested_boxes } },
        href: moderationHref("evidence", e.evidence.id),
        links: [{ key: "claim", href: moderationHref("claims", e.claim_id) }],
      })),
    ),
    facts: factsOf([
      { key: "replies", n: items.filter((e) => e.entry_role === "respondent").length },
      { key: "boxes", n: items.filter((e) => e.suggested_boxes > 0).length, tone: "warn" },
    ]),
  };
}

function ticketItem(t: TicketRow): WaitingItem {
  return {
    id: t.id,
    at: t.created_at,
    title: t.reason_name,
    sub: t.target_label ?? t.subject_name,
    ref: t.number,
    href: itemHref("tickets", t.id),
    links: [{ key: "account", href: moderationHref("users", t.author.user_id) }],
  };
}

async function ticketsQueue(signal: AbortSignal): Promise<QueueSummary> {
  const page = await unwrap(
    api.GET("/api/v1/admin/tickets", { params: { query: { status: "open", limit: 100 } }, signal }),
  );
  const open = page.items.filter((t) => t.status !== "handled");
  return {
    count: page.counts.open,
    more: false,
    head: headOf(open.map(ticketItem)),
    facts: factsOf([
      { key: "overdue", n: page.counts.overdue, tone: "red" },
      { key: "received", n: page.counts.received },
      { key: "inProgress", n: page.counts.in_progress },
    ]),
  };
}

async function communityQueue(signal: AbortSignal): Promise<QueueSummary> {
  const [stats, page] = await Promise.all([
    unwrap(api.GET("/api/v1/moderation/content/stats", { signal })),
    unwrap(
      api.GET("/api/v1/moderation/content", {
        params: { query: { status: "open", limit: 5 } },
        signal,
      }),
    ),
  ]);
  return {
    count: stats.open_items,
    more: false,
    head: headOf(
      page.items.map((m) => ({
        id: m.target_id,
        at: m.first_reported_at ?? m.content.created_at,
        title: m.content.title || m.content.body.slice(0, 120),
        sub: m.community.name,
        // the community page opens a case by its kind and id ("post:<id>", "comment:<id>")
        href: itemHref("community", `${m.target_type}:${m.target_id}`),
        links: [
          { key: "post", href: postHref(m.post_id) },
          ...(m.author
            ? [{ key: "account" as const, href: moderationHref("users", m.author.user_id) }]
            : []),
        ],
      })),
    ),
    facts: factsOf([
      { key: "fromMembers", n: stats.open_user_items },
      { key: "fromAi", n: stats.open_ai_items },
      { key: "autoHidden", n: stats.auto_hidden, tone: "warn" },
    ]),
  };
}

async function marketReportsQueue(signal: AbortSignal): Promise<QueueSummary> {
  const page = await unwrap(
    api.GET("/api/v1/moderation/market", {
      params: { query: { status: "open", limit: LIMIT.market } },
      signal,
    }),
  );
  const items = page.items;
  return {
    count: items.length,
    more: page.next_cursor != null,
    head: headOf(
      items.map((m) => ({
        id: m.target_id,
        at: m.first_reported_at ?? "",
        title: m.target_type === "product" ? m.product_name : (m.body ?? m.product_name),
        sub: m.store_name,
        href: itemHref("market", m.target_id, "reports", { t: m.target_type }),
        links: [
          { key: "product", href: productHref(m.product_id) },
          ...(m.author
            ? [{ key: "account" as const, href: moderationHref("users", m.author.user_id) }]
            : []),
        ],
      })),
    ),
    facts: factsOf([
      { key: "products", n: items.filter((m) => m.target_type === "product").length },
      { key: "comments", n: items.filter((m) => m.target_type === "pcomment").length },
    ]),
  };
}

async function marketProductsQueue(signal: AbortSignal): Promise<QueueSummary> {
  const page = await unwrap(
    api.GET("/api/v1/admin/products/review", { params: { query: { limit: 50 } }, signal }),
  );
  return {
    count: page.total,
    more: false,
    head: headOf(
      page.items.map((p) => ({
        id: p.id,
        at: p.submitted_at,
        title: p.name,
        sub: p.store.name ?? p.store.handle ?? null,
        href: itemHref("market", p.id, "products"),
        links: [{ key: "store", href: p.store.url, external: true }],
      })),
    ),
    facts: [],
  };
}

async function reviewPhotosQueue(signal: AbortSignal): Promise<QueueSummary> {
  const items = await unwrap(
    api.GET("/api/v1/moderation/review-photos", {
      params: { query: { limit: LIMIT.photos } },
      signal,
    }),
  );
  return {
    count: items.length,
    more: items.length >= LIMIT.photos,
    head: headOf(
      items.map((p) => ({
        id: p.media_id,
        at: p.waiting_since, // sent for checking (with its review)
        title: p.store.name,
        sub: p.stars != null ? { msg: "stars", values: { n: p.stars } } : null,
        ref: p.order_reference,
        // the photos queue opens a photo by its rating and media ("<rating>.<media>")
        href: itemHref("reviews", `${p.rating_id}.${p.media_id}`, "photos"),
        links: [
          ...(p.store.slug ? [{ key: "storePage" as const, href: storeHref(p.store.slug) }] : []),
          { key: "account" as const, href: moderationHref("users", p.rater_user_id) },
        ],
      })),
    ),
    facts: factsOf([
      { key: "flagged", n: items.filter((p) => p.check?.state === "flag").length, tone: "warn" },
    ]),
  };
}

async function ratingsQueue(signal: AbortSignal): Promise<QueueSummary> {
  const items = await unwrap(api.GET("/api/v1/moderation/ratings", { signal }));
  return {
    count: items.length,
    more: false,
    head: headOf(
      items.map((r) => ({
        id: r.id,
        at: r.created_at,
        title: storeTitle(r.store),
        sub: { msg: "stars", values: { n: r.stars } },
        ref: r.order_reference,
        href: itemHref("reviews", r.id, "ratings"),
        links: [
          ...(r.proof_evidence_id
            ? [{ key: "evidence" as const, href: moderationHref("evidence", r.proof_evidence_id) }]
            : []),
          { key: "account" as const, href: moderationHref("users", r.rater_user_id) },
        ],
      })),
    ),
    facts: [],
  };
}

async function ownershipQueue(signal: AbortSignal): Promise<QueueSummary> {
  const items = await unwrap(api.GET("/api/v1/moderation/ownership", { signal }));
  const soon = Date.now() + 24 * 3_600_000;
  return {
    count: items.length,
    more: false,
    head: headOf(
      items.map((o) => ({
        id: o.id,
        at: o.requested_at,
        title: storeTitle(o.store),
        sub: { msg: "attempts", values: { n: o.attempts } },
        ref: o.code,
        href: itemHref("stores", o.id, "ownership"),
        links: [
          ...(o.evidence_id
            ? [{ key: "evidence" as const, href: moderationHref("evidence", o.evidence_id) }]
            : []),
          { key: "account" as const, href: moderationHref("users", o.requested_by) },
          { key: "store" as const, href: o.store.url, external: true },
        ],
      })),
    ),
    facts: factsOf([
      {
        key: "expiring",
        n: items.filter((o) => Date.parse(o.expires_at) < soon).length,
        tone: "warn",
      },
      {
        key: "alreadyVerified",
        n: items.filter((o) => o.store_currently_verified).length,
        tone: "warn",
      },
    ]),
  };
}

async function appealsQueue(signal: AbortSignal): Promise<QueueSummary> {
  const items = await unwrap(api.GET("/api/v1/moderation/appeals", { signal }));
  return {
    count: items.length,
    more: false,
    head: headOf(
      items.map((a) => ({
        id: a.id,
        at: a.created_at,
        title: a.text.slice(0, 140),
        sub: { msg: "appealOn", values: { target: a.target_type } },
        href: itemHref("appeals", a.id),
        links: [
          { key: "account" as const, href: moderationHref("users", a.appellant_id) },
          ...(a.target_type === "claim"
            ? [{ key: "claim" as const, href: moderationHref("claims", a.target_id) }]
            : []),
        ],
      })),
    ),
    facts: factsOf([
      { key: "decisionChanged", n: items.filter((a) => !a.decision_current).length, tone: "warn" },
    ]),
  };
}

async function scoresQueue(signal: AbortSignal): Promise<QueueSummary> {
  const items = await unwrap(api.GET("/api/v1/moderation/scores/pending", { signal }));
  return {
    count: items.length,
    more: false,
    head: headOf(
      items.map((s) => ({
        id: s.cluster_id,
        at: s.computed_at,
        title: s.proposed_tier ?? s.tier,
        titleKind: "tier",
        sub: { msg: "score", values: { score: Math.round(s.score * 10) / 10, side: s.side } },
        ref: s.score_version,
        // the tiers queue opens a target by its cluster and side
        href: itemHref("stores", `${s.cluster_id}:${s.side}`, "tiers"),
      })),
    ),
    facts: [],
  };
}

async function watcherQueue(signal: AbortSignal): Promise<QueueSummary> {
  const page = await getOpenAlerts(LIMIT.watcher, signal);
  return {
    count: page.items.length,
    more: page.next_cursor != null,
    head: headOf(page.items.map(alertItem)),
    facts: factsOf([
      {
        key: "attention",
        n: page.items.filter((a) => a.severity === "attention").length,
        tone: "red",
      },
    ]),
  };
}

export function alertItem(a: WatcherAlert): WaitingItem {
  const target = typeof a.detail.target === "string" ? a.detail.target : null;
  return {
    id: a.id,
    at: a.created_at,
    title: a.kind,
    titleKind: "watcher",
    sub: target ? targetText(target) : null,
    href: itemHref("ai", a.id, "watcher"),
    links:
      a.subject_type === "user" && a.subject_id
        ? [{ key: "account", href: moderationHref("users", a.subject_id) }]
        : [],
  };
}

/** One loader per queue of `QUEUES` (a missing one does not compile). */
export const LOADERS: Record<QueueId, (signal: AbortSignal) => Promise<QueueSummary>> = {
  claims_submitted: claimQueue("submitted"),
  claims_final_review: claimQueue("final_review"),
  claims_disputed: claimQueue("disputed"),
  claims_evidence_requested: claimQueue("evidence_requested"),
  evidence: evidenceQueue,
  appeals: appealsQueue,
  tickets: ticketsQueue,
  community: communityQueue,
  market_reports: marketReportsQueue,
  market_products: marketProductsQueue,
  review_photos: reviewPhotosQueue,
  ratings: ratingsQueue,
  ownership: ownershipQueue,
  scores: scoresQueue,
  watcher: watcherQueue,
};

/* ---------------------------------------------------------------- my work */

export interface MyWork {
  claims: { stage: MyStage; item: WaitingItem }[];
  tickets: WaitingItem[];
}

/** The claims held by me (every stage) and the open tickets assigned to me. */
export async function getMyWork(_: true, signal: AbortSignal): Promise<MyWork> {
  const [stages, tickets] = await Promise.all([
    Promise.all(MY_STAGES.map((stage) => claimsAt(stage, true, signal))),
    unwrap(
      api.GET("/api/v1/admin/tickets", {
        params: { query: { status: "open", assigned: "me", limit: 100 } },
        signal,
      }),
    ),
  ]);
  return {
    claims: stages
      .flatMap((items, i) => {
        const stage = MY_STAGES[i] ?? "submitted";
        return items.map((q) => ({ stage, item: claimItem(q, stage) }));
      })
      .sort((a, b) => Date.parse(a.item.at) - Date.parse(b.item.at)),
    tickets: headOf(tickets.items.map(ticketItem), 100),
  };
}
