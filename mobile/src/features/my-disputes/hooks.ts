import { useCallback, useEffect, useRef, useState } from "react";

import { isTransient } from "@/lib/load";
import { OFFLINE_KEYS, withOffline } from "@/lib/offline";

import {
  answerProposal,
  deleteDraft,
  getAbout,
  getClaim,
  getCounts,
  getDrafts,
  getFiled,
  getFollowedPage,
  getTodo,
  markAllSeen,
  unfollow as unfollowCall,
  type ClaimCounts,
  type ClaimDetail,
  type ClaimDraft,
  type FollowedDispute,
} from "./api";
import { buildRows, type Row } from "./data";

export type DetailState = ClaimDetail | "error";

export function useMyDisputes(followedWanted: boolean) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [counts, setCounts] = useState<ClaimCounts | null>(null);
  const [drafts, setDrafts] = useState<ClaimDraft[] | null>(null);
  const [followed, setFollowed] = useState<FollowedDispute[] | null>(null);
  const [followedNext, setFollowedNext] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [details, setDetails] = useState<Record<string, DetailState>>({});
  const [seenAll, setSeenAll] = useState(false);
  const [seen, setSeen] = useState<ReadonlySet<string>>(() => new Set());
  const [seenMoved, setSeenMoved] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [offlineAt, setOfflineAt] = useState<number | null>(null);
  const controller = useRef<AbortController | null>(null);

  const loadAll = useCallback(() => {
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    const s = c.signal;
    const main = withOffline(OFFLINE_KEYS.disputes, () =>
      Promise.all([getFiled(s), getAbout(s), getTodo(s).catch(() => [])]),
    ).then(
      ({ value: [filed, about, todo], offlineAt: at }) => {
        setRows(buildRows(filed, about, todo));
        setOfflineAt(at);
        setFailure(null);
      },
      (error: unknown) => {
        if (s.aborted) return;
        if (isTransient(error)) setFailure(error);
        else setRows((prev) => prev ?? []);
      },
    );
    const numbers = withOffline(OFFLINE_KEYS.disputesCounts, () => getCounts(s)).then(
      (c) => setCounts(c.value),
      () => undefined,
    );
    const kept = getDrafts(s).then(setDrafts, () => {
      if (!s.aborted) setDrafts((prev) => prev ?? []);
    });
    return Promise.all([main, numbers, kept]);
  }, []);

  useEffect(() => {
    void loadAll();
    return () => controller.current?.abort();
  }, [loadAll]);

  useEffect(() => {
    if (!followedWanted || followed !== null) return;
    const c = new AbortController();
    getFollowedPage(null, c.signal).then(
      (page) => {
        setFollowed(page.items);
        setFollowedNext(page.next_cursor);
      },
      () => {
        if (!c.signal.aborted) setFollowed([]);
      },
    );
    return () => c.abort();
  }, [followedWanted, followed]);

  const moreFollowed = useCallback(() => {
    if (!followedNext || loadingMore) return;
    setLoadingMore(true);
    getFollowedPage(followedNext)
      .then(
        (page) => {
          setFollowed((list) => {
            const known = new Set((list ?? []).map((d) => d.case_number));
            return [...(list ?? []), ...page.items.filter((d) => !known.has(d.case_number))];
          });
          setFollowedNext(page.next_cursor);
        },
        () => undefined,
      )
      .finally(() => setLoadingMore(false));
  }, [followedNext, loadingMore]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setNow(Date.now());
    setDetails({});
    setSeenAll(false);
    setSeen(new Set());
    setSeenMoved(0);
    setFollowed(null);
    setFollowedNext(null);
    try {
      await loadAll();
    } finally {
      setRefreshing(false);
    }
  }, [loadAll]);

  const loadDetail = useCallback((claimId: string) => {
    getClaim(claimId).then(
      (d) => setDetails((prev) => ({ ...prev, [claimId]: d })),
      () => setDetails((prev) => ({ ...prev, [claimId]: "error" })),
    );
  }, []);

  const markOpened = useCallback(
    (key: string, moved: boolean, send: () => Promise<void>) => {
      if (seen.has(key)) return;
      setSeen((prev) => new Set(prev).add(key));
      if (!moved) return;
      setSeenMoved((n) => n + 1);
      void send().catch(() => undefined);
    },
    [seen],
  );

  const seeAll = useCallback(() => {
    setSeenAll(true);
    void markAllSeen().catch(() => undefined);
  }, []);

  const removeDraft = useCallback((id: string) => {
    setDrafts((prev) => (prev ?? []).filter((d) => d.id !== id));
    setCounts((c) => (c ? { ...c, drafts: Math.max(0, c.drafts - 1) } : c));
    void deleteDraft(id).catch(() => undefined);
  }, []);

  const unfollow = useCallback(async (caseNumber: string): Promise<boolean> => {
    setFollowed((prev) => (prev ?? []).filter((d) => d.case_number !== caseNumber));
    setCounts((prev) => (prev ? { ...prev, followed: Math.max(0, prev.followed - 1) } : prev));
    try {
      await unfollowCall(caseNumber);
      return true;
    } catch {
      setFollowed(null);
      setFollowedNext(null);
      return false;
    }
  }, []);

  const answer = useCallback(
    async (claimId: string, resolutionId: string, accept: boolean) => {
      await answerProposal(claimId, resolutionId, accept);
      loadDetail(claimId);
      void loadAll();
    },
    [loadAll, loadDetail],
  );

  const moved = seenAll ? 0 : Math.max(0, (counts?.moved_since_visit ?? 0) - seenMoved);

  const retry = useCallback(() => {
    setFailure(null);
    void loadAll();
  }, [loadAll]);

  return {
    rows,
    failure,
    retry,
    counts,
    drafts,
    followed,
    followedNext,
    loadingMore,
    details,
    seenAll,
    seen,
    moved,
    refreshing,
    now,
    offlineAt,
    refresh,
    loadDetail,
    markOpened,
    seeAll,
    removeDraft,
    unfollow,
    moreFollowed,
    answer,
  };
}
