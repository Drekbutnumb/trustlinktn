import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { useReference } from "@/lib/api";
import { useLocale, useTranslations } from "@/lib/i18n";

import {
  deleteDraft,
  getAbout,
  getClaim,
  getCounts,
  getDrafts,
  getFiled,
  getFollowed,
  getTodo,
  markAllSeen,
  unfollowDispute,
  type ClaimCounts,
  type ClaimDetail,
  type ClaimDraft,
  type FollowedDispute,
} from "./api";
import { buildRows, type Row } from "./data";

/** A claim's details once unfolded (`GET /claims/{id}`), or "error" when they could not be read. */
export type DetailState = ClaimDetail | "error";

/**
 * Everything "Mes litiges" reads, as on the website: my claims (filed by me, about me) with what
 * waits for me, the four numbers, the drafts, and "Suivis" when its tab is first opened. Pull to
 * refresh reads it all again.
 */
export function useMyDisputes(followedWanted: boolean) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [counts, setCounts] = useState<ClaimCounts | null>(null);
  const [drafts, setDrafts] = useState<ClaimDraft[] | null>(null);
  const [followed, setFollowed] = useState<FollowedDispute[] | null>(null);
  const [details, setDetails] = useState<Record<string, DetailState>>({});
  const [seenAll, setSeenAll] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const controller = useRef<AbortController | null>(null);

  const loadAll = useCallback(() => {
    controller.current?.abort();
    const c = new AbortController();
    controller.current = c;
    const s = c.signal;
    const main = Promise.all([getFiled(s), getAbout(s), getTodo(s).catch(() => [])]).then(
      ([filed, about, todo]) => setRows(buildRows(filed, about, todo)),
      () => {
        if (!s.aborted) setRows((prev) => prev ?? []);
      },
    );
    const numbers = getCounts(s).then(setCounts, () => undefined);
    const kept = getDrafts(s).then(setDrafts, () => {
      if (!s.aborted) setDrafts((prev) => prev ?? []);
    });
    return Promise.all([main, numbers, kept]);
  }, []);

  useEffect(() => {
    void loadAll();
    return () => controller.current?.abort();
  }, [loadAll]);

  // "Suivis" is read when its tab is first opened (and again after a refresh)
  useEffect(() => {
    if (!followedWanted || followed !== null) return;
    const c = new AbortController();
    getFollowed(c.signal).then(setFollowed, () => {
      if (!c.signal.aborted) setFollowed([]);
    });
    return () => c.abort();
  }, [followedWanted, followed]);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    setNow(Date.now());
    setDetails({});
    setSeenAll(false);
    setFollowed(null);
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

  /** "Tout marquer comme vu": the banner and the dots go at once. */
  const seeAll = useCallback(() => {
    setSeenAll(true);
    void markAllSeen().catch(() => undefined);
  }, []);

  const removeDraft = useCallback((id: string) => {
    setDrafts((prev) => (prev ?? []).filter((d) => d.id !== id));
    void deleteDraft(id).catch(() => undefined);
  }, []);

  /** "Ne plus suivre": the row leaves at once; a failure reads the list again. */
  const unfollow = useCallback(async (caseNumber: string): Promise<boolean> => {
    setFollowed((prev) => (prev ?? []).filter((d) => d.case_number !== caseNumber));
    setCounts((prev) => (prev ? { ...prev, followed: Math.max(0, prev.followed - 1) } : prev));
    try {
      await unfollowDispute(caseNumber);
      return true;
    } catch {
      setFollowed(null);
      return false;
    }
  }, []);

  return {
    rows,
    counts,
    drafts,
    followed,
    details,
    seenAll,
    refreshing,
    now,
    refresh,
    loadDetail,
    seeAll,
    removeDraft,
    unfollow,
  };
}

/**
 * A claim type's name, as the website's `useLookupWords().type`: the database's word in the app's
 * language (`GET /reference`), else the website's own word (`claimTypes.<code>`), else the code.
 */
export function useTypeWord(): (code: string | null | undefined) => string | null {
  const locale = useLocale();
  const { data } = useReference();
  const types = useTranslations("claimTypes");
  return useMemo(
    () => (code: string | null | undefined) => {
      if (!code) return null;
      const words = data?.names?.claim_types?.[code];
      const fromApi = words?.[locale as "fr" | "ar" | "en"];
      if (fromApi && fromApi.trim()) return fromApi;
      return types.has(code) ? types(code) : code;
    },
    [data, locale, types],
  );
}
