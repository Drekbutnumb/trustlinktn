"use client";

import { useCallback, useEffect, useState } from "react";

import { api, unwrap } from "@/lib/api";

export interface RefusalAppealState {
  ready: boolean;
  appealable: boolean;
  appeal: { status: string; decision_reason: string | null; created_at: string } | null;
  file: (text: string) => Promise<void>;
}

export function fileRefusalAppeal(challengeId: string, text: string): Promise<unknown> {
  return unwrap(
    api.POST("/api/v1/appeals", {
      body: { target_type: "ownership_rejection", target_id: challengeId, text },
    }),
  );
}

export function useRefusalAppeal(challengeId: string | null): RefusalAppealState {
  const [tick, setTick] = useState(0);
  const [state, setState] = useState<Omit<RefusalAppealState, "file">>({
    ready: false,
    appealable: false,
    appeal: null,
  });
  useEffect(() => {
    if (!challengeId) return;
    const c = new AbortController();
    Promise.all([
      unwrap(api.GET("/api/v1/me/ownership-challenges", { signal: c.signal })),
      unwrap(api.GET("/api/v1/me/appeals", { signal: c.signal })),
    ]).then(
      ([attempts, appeals]) => {
        const mine = attempts.find((a) => a.id === challengeId);
        const appeal =
          appeals.find(
            (a) => a.target_type === "ownership_rejection" && a.target_id === challengeId,
          ) ?? null;
        setState({
          ready: true,
          appealable: !!mine?.appealable && !appeal,
          appeal: appeal
            ? {
                status: appeal.status,
                decision_reason: appeal.decision_reason,
                created_at: appeal.created_at,
              }
            : null,
        });
      },
      () => setState((s) => ({ ...s, ready: true })),
    );
    return () => c.abort();
  }, [challengeId, tick]);
  const file = useCallback(
    async (text: string) => {
      if (!challengeId) return;
      await fileRefusalAppeal(challengeId, text);
      setTick((n) => n + 1);
    },
    [challengeId],
  );
  return { ...state, file };
}

export const APPEAL_MIN_CHARS = 20;
