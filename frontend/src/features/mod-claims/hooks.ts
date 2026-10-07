"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import { ApiError } from "@/lib/api";

import { getCase, listQueue, type ClaimCase, type QueueItem, type QueueStage } from "./api";
import { isCaseErrorCode, QUEUE_LIMIT, STAGES } from "./data";

/** The clock of the ages: a new "now" every minute (never set during render). */
export function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}

/**
 * The words of an API error: the app's `errors.codes` when it has the code, else this page's own
 * (`modClaims.errors.<code>`), else a generic line. 403 forbidden says "staff only" in one line.
 */
export function useErrorText(): (e: unknown) => string {
  const codes = useTranslations("errors.codes");
  const t = useTranslations("modClaims.errors");
  return useCallback(
    (e: unknown) => {
      if (!(e instanceof ApiError)) return t("generic");
      if (e.code === "forbidden") return t("forbidden");
      if (isCaseErrorCode(e.code)) return t(e.code);
      if (codes.has(e.code as never)) return codes(e.code as never);
      if (e.status === 0) return t("network");
      return t("generic");
    },
    [codes, t],
  );
}

export interface QueuesState {
  /** Every queue, loaded together so each button shows its real count. */
  queues: Partial<Record<QueueStage, QueueItem[]>>;
  /** First load of these filters still running (the previous queues stay shown on a refresh). */
  loading: boolean;
  refreshing: boolean;
  error: unknown;
  refresh: () => void;
}

type Loaded = { key: string; queues: Partial<Record<QueueStage, QueueItem[]>>; error: unknown };

/** The four queues of `GET /moderation/claims`, for "mine" or for everyone. */
export function useQueues(mine: boolean): QueuesState {
  const [round, setRound] = useState(0);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const key = `${mine ? "mine" : "all"}:${round}`;
  useEffect(() => {
    const c = new AbortController();
    Promise.allSettled(
      STAGES.map((stage) => listQueue({ stage, mine, limit: QUEUE_LIMIT }, c.signal)),
    ).then((results) => {
      if (c.signal.aborted) return;
      const queues: Partial<Record<QueueStage, QueueItem[]>> = {};
      let error: unknown = null;
      results.forEach((r, i) => {
        if (r.status === "fulfilled") queues[STAGES[i]!] = r.value;
        else error ??= r.reason;
      });
      setLoaded({ key, queues, error: Object.keys(queues).length ? null : error });
    });
    return () => c.abort();
  }, [key, mine]);
  const refresh = useCallback(() => setRound((n) => n + 1), []);
  const sameFilters = loaded?.key.split(":")[0] === key.split(":")[0];
  return {
    queues: sameFilters ? (loaded?.queues ?? {}) : {},
    loading: !sameFilters,
    refreshing: sameFilters && loaded?.key !== key,
    error: sameFilters ? loaded?.error : null,
    refresh,
  };
}

export interface CaseState {
  data: ClaimCase | null;
  error: unknown;
  loading: boolean;
  reload: () => void;
  /** Put a fresher piece in place (e.g. the AI checks just re-run). */
  patch: (fn: (c: ClaimCase) => ClaimCase) => void;
}

/** One claim case (`GET /moderation/claims/{id}`); a reload keeps the case on screen. */
export function useCase(id: string): CaseState {
  const [round, setRound] = useState(0);
  const [loaded, setLoaded] = useState<{
    key: string;
    data: ClaimCase | null;
    error: unknown;
  } | null>(null);
  const key = `${id}:${round}`;
  useEffect(() => {
    const c = new AbortController();
    getCase(id, c.signal).then(
      (data) => setLoaded({ key, data, error: null }),
      (error: unknown) => {
        if (!c.signal.aborted) setLoaded({ key, data: null, error });
      },
    );
    return () => c.abort();
  }, [id, key]);
  const sameCase = loaded?.key.split(":")[0] === id;
  const reload = useCallback(() => setRound((n) => n + 1), []);
  const patch = useCallback(
    (fn: (c: ClaimCase) => ClaimCase) =>
      setLoaded((l) => (l?.data ? { ...l, data: fn(l.data) } : l)),
    [],
  );
  return {
    data: sameCase ? (loaded?.data ?? null) : null,
    error: sameCase ? loaded?.error : null,
    loading: !sameCase,
    reload,
    patch,
  };
}

/** A small loader for one call tied to an id (score, public respondent...). */
export function useLoad<T>(
  key: string | null,
  load: (signal: AbortSignal) => Promise<T>,
): { data: T | null; error: unknown; loading: boolean; reload: () => void; set: (v: T) => void } {
  const [round, setRound] = useState(0);
  const [loaded, setLoaded] = useState<{ key: string; data: T | null; error: unknown } | null>(
    null,
  );
  const full = key ? `${key}#${round}` : null;
  useEffect(() => {
    if (!full) return;
    const c = new AbortController();
    load(c.signal).then(
      (data) => setLoaded({ key: full, data, error: null }),
      (error: unknown) => {
        if (!c.signal.aborted) setLoaded({ key: full, data: null, error });
      },
    );
    return () => c.abort();
    // `load` is a new function each render: the key says when to load again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);
  const same = !!key && loaded?.key.split("#")[0] === key;
  return {
    data: same ? (loaded?.data ?? null) : null,
    error: same ? loaded?.error : null,
    loading: !!key && loaded?.key !== full,
    reload: useCallback(() => setRound((n) => n + 1), []),
    set: useCallback((v: T) => setLoaded((l) => (l ? { ...l, data: v } : l)), []),
  };
}
