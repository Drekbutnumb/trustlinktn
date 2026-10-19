"use client";

import { createContext, useContext, useState } from "react";

import { getEvidenceUrl } from "../api";
import { useLoad } from "../hooks";

const FRESH_MS = 4 * 60_000;

type Cache = Map<string, { at: number; url: Promise<string> }>;

const ThumbsContext = createContext<Cache | null>(null);

export function ThumbsProvider({ children }: { children: React.ReactNode }) {
  const [cache] = useState<Cache>(() => new Map());
  return <ThumbsContext.Provider value={cache}>{children}</ThumbsContext.Provider>;
}

export function useThumb(evidenceId: string | null) {
  const cache = useContext(ThumbsContext);
  return useLoad(evidenceId ? `thumb:${evidenceId}` : null, (signal) => {
    const id = evidenceId!;
    if (!cache) return getEvidenceUrl(id, "original", signal);
    const hit = cache.get(id);
    if (hit && Date.now() - hit.at < FRESH_MS) return hit.url;
    const url = getEvidenceUrl(id, "original");
    cache.set(id, { at: Date.now(), url });
    url.catch(() => cache.delete(id));
    return url;
  });
}
