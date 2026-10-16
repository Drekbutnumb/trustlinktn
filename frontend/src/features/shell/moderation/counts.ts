"use client";

import { useEffect, useSyncExternalStore } from "react";

import { api, ApiError, unwrap } from "@/lib/api";

import { COUNTED, type CountedSection, type ModSection } from "./sections";

/**
 * The numbers on the moderator tabs: what waits for a moderator in a section, the same number the
 * section itself shows (claims to review, open tickets, open appeals, suggested identity links,
 * flagged buyer checks, background work that fails).
 * One small store for every page: the frame asks the API for what is missing or old; a page that
 * already read a queue hands its number over (`counts` of the frame) so nothing is asked twice.
 */
export type ModCounts = Partial<Record<ModSection, number>>;

/** A number older than this is asked again when a page opens. */
const FRESH_MS = 15_000;
/** The claims queue is read up to this many (more shows "99+" anyway). */
const CLAIMS_LIMIT = 100;

const state: { counts: ModCounts; at: Partial<Record<ModSection, number>> } = {
  counts: {},
  at: {},
};
let snapshot: ModCounts = {};
const listeners = new Set<() => void>();
const asking = new Set<ModSection>();
/** Numbers this viewer may not read (403): not asked again while the same account is signed in. */
const refused = new Set<ModSection>();
let viewer: string | null = null;
/** The signed-in account's role: an administrator-only number is never asked by a moderator. */
let viewerRole: string | null = null;

/** Numbers only an administrator may read (`GET /admin/stats`). */
const ADMIN_ONLY: ReadonlySet<CountedSection> = new Set(["system"]);

function emit(): void {
  snapshot = { ...state.counts };
  listeners.forEach((l) => l());
}

/** A page's own reading of a section's number (same meaning as the tab's). */
export function publishModCounts(counts: ModCounts, now = Date.now()): void {
  let changed = false;
  for (const id of COUNTED) {
    const n = counts[id];
    if (typeof n !== "number" || !Number.isFinite(n)) continue;
    state.at[id] = now;
    if (state.counts[id] !== n) {
      state.counts[id] = n;
      changed = true;
    }
  }
  if (changed) emit();
}

/** Forget how old the numbers are (after a decision): the open frame asks again now. */
export function refreshModCounts(): void {
  state.at = {};
  if (listeners.size) void loadCounts();
}

/** Only for the tests: an empty store. */
export function resetModCounts(): void {
  viewerRole = null;
  state.counts = {};
  state.at = {};
  asking.clear();
  refused.clear();
  emit();
}

function stale(id: ModSection, now: number): boolean {
  const at = state.at[id];
  return at === undefined || now - at > FRESH_MS;
}

type Loader = () => Promise<number | null>;

/** How each counted tab reads its number (null: this viewer may not read it). */
const LOADERS: Record<CountedSection, Loader> = {
  claims: async () =>
    (
      await unwrap(
        api.GET("/api/v1/moderation/claims", {
          params: { query: { stage: "submitted", mine: false, limit: CLAIMS_LIMIT } },
        }),
      )
    ).length,
  tickets: async () =>
    (
      await unwrap(
        api.GET("/api/v1/admin/tickets", { params: { query: { status: "open", limit: 1 } } }),
      )
    ).counts.open,
  appeals: async () => (await unwrap(api.GET("/api/v1/moderation/appeals"))).length,
  // suggested identity links waiting for a decision
  identity: async () =>
    (
      await unwrap(
        api.GET("/api/v1/moderation/identity/suggestions", { params: { query: { limit: 1 } } }),
      )
    ).total,
  // accounts whose buyer checks far exceed their orders (open flags)
  buyerReports: async () =>
    (
      await unwrap(
        api.GET("/api/v1/moderation/buyer-reports/flags", { params: { query: { limit: 1 } } }),
      )
    ).open,
  // administrators only (a moderator gets 403: no number)
  system: async () => {
    const s = await unwrap(api.GET("/api/v1/admin/stats"));
    return s.queues.jobs_failing + s.queues.evidence_failed;
  },
};

/** Ask the API for every number that is missing or old (each one alone: one failing is no pill). */
export async function loadCounts(now = Date.now()): Promise<void> {
  await Promise.all(
    COUNTED.filter(
      (id) =>
        stale(id, now) &&
        !asking.has(id) &&
        !refused.has(id) &&
        !(ADMIN_ONLY.has(id) && viewerRole !== null && viewerRole !== "admin"),
    ).map(async (id) => {
      asking.add(id);
      try {
        const n = await LOADERS[id]();
        if (n !== null) publishModCounts({ [id]: n });
        else state.at[id] = Date.now();
      } catch (e) {
        // refused (403): never again; failed: no pill, asked again on the next page
        if (e instanceof ApiError && e.status === 403) refused.add(id);
        state.at[id] = Date.now();
      } finally {
        asking.delete(id);
      }
    }),
  );
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const EMPTY: ModCounts = {};

/** Another account signed in this tab: nothing of the previous one is kept. */
function forViewer(id: string | null | undefined, role: string | null | undefined): void {
  if (id && id !== viewer) {
    if (viewer !== null) resetModCounts();
    viewer = id;
  }
  if (role !== undefined) viewerRole = role;
}

/**
 * The tab numbers, kept fresh while a moderator page is open (`viewerId`: who is signed in, null
 * while the session is being restored: nothing is asked before it, or it would answer 401;
 * `role`: an administrator-only number is left out for a moderator, never asked to get a 403).
 */
export function useModCounts(
  given?: ModCounts,
  viewerId?: string | null,
  role?: string | null,
): ModCounts {
  const counts = useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => EMPTY,
  );
  const key = given ? COUNTED.map((id) => given[id] ?? "").join("|") : "";
  useEffect(() => {
    if (viewerId === null) return;
    forViewer(viewerId, role);
    if (given) publishModCounts(given);
    void loadCounts();
    // the page's numbers are read through `key` (a new object each render is not a change)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, viewerId, role]);
  return counts;
}
