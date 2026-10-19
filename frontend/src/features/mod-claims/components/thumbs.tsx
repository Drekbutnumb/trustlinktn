"use client";

import { createContext, useContext, useState } from "react";

import { getEvidenceUrl } from "../api";
import { useLoad } from "../hooks";

const FRESH_MS = 4 * 60_000;

type Cache = Map<string, { at: number; url: Promise<string> }>;

const ThumbsContext = createContext<Cache | null>(null);
const LockedContext = createContext(false);

export function ThumbsProvider({
  children,
  locked = false,
}: {
  children: React.ReactNode;
  locked?: boolean;
}) {
  const [cache] = useState<Cache>(() => new Map());
  return (
    <LockedContext.Provider value={locked}>
      <ThumbsContext.Provider value={cache}>{children}</ThumbsContext.Provider>
    </LockedContext.Provider>
  );
}

export function useOriginalsLocked(): boolean {
  return useContext(LockedContext);
}

export function useThumb(evidenceId: string | null) {
  const cache = useContext(ThumbsContext);
  const locked = useContext(LockedContext);
  const id = locked ? null : evidenceId;
  return useLoad(id ? `thumb:${id}` : null, (signal) => {
    const key = id!;
    if (!cache) return getEvidenceUrl(key, "original", signal);
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < FRESH_MS) return hit.url;
    const url = getEvidenceUrl(key, "original");
    cache.set(key, { at: Date.now(), url });
    url.catch(() => cache.delete(key));
    return url;
  });
}
