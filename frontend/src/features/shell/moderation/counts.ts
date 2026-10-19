"use client";

import { useEffect, useSyncExternalStore } from "react";

import { api, ApiError, unwrap } from "@/lib/api";

import { COUNTED, type CountedSection, type ModSection } from "./sections";

export type ModCounts = Partial<Record<ModSection, number>>;

const FRESH_MS = 15_000;
const CLAIMS_LIMIT = 100;

const state: { counts: ModCounts; at: Partial<Record<ModSection, number>> } = {
  counts: {},
  at: {},
};
let snapshot: ModCounts = {};
const listeners = new Set<() => void>();
const asking = new Set<ModSection>();
const refused = new Set<ModSection>();
let viewer: string | null = null;
let viewerRole: string | null = null;

const ADMIN_ONLY: ReadonlySet<CountedSection> = new Set(["system"]);

function emit(): void {
  snapshot = { ...state.counts };
  listeners.forEach((l) => l());
}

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

export function refreshModCounts(): void {
  state.at = {};
  if (listeners.size) void loadCounts();
}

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
  identity: async () =>
    (
      await unwrap(
        api.GET("/api/v1/moderation/identity/suggestions", { params: { query: { limit: 1 } } }),
      )
    ).total,
  buyerReports: async () =>
    (
      await unwrap(
        api.GET("/api/v1/moderation/buyer-reports/flags", { params: { query: { limit: 1 } } }),
      )
    ).open,
  system: async () => {
    const s = await unwrap(api.GET("/api/v1/admin/stats"));
    return s.queues.jobs_failing + s.queues.evidence_failed;
  },
};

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

function forViewer(id: string | null | undefined, role: string | null | undefined): void {
  if (id && id !== viewer) {
    if (viewer !== null) resetModCounts();
    viewer = id;
  }
  if (role !== undefined) viewerRole = role;
}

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, viewerId, role]);
  return counts;
}
