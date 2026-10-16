"use client";

import { createContext, useContext, useState } from "react";

import { getEvidenceUrl } from "../api";
import { useLoad } from "../hooks";

/** The API's staff view links last 5 minutes (backend redaction.py VIEW_URL_TTL): reuse for 4. */
const FRESH_MS = 4 * 60_000;

type Cache = Map<string, { at: number; url: Promise<string> }>;

const ThumbsContext = createContext<Cache | null>(null);

/**
 * One staff view link per file for the whole case: the strip under the title and the tiles of the
 * entries show the same pictures, and each view of an original is logged by the API, so the page
 * asks once and shares the link.
 */
export function ThumbsProvider({ children }: { children: React.ReactNode }) {
  const [cache] = useState<Cache>(() => new Map());
  return <ThumbsContext.Provider value={cache}>{children}</ThumbsContext.Provider>;
}

/** The picture of an evidence file (the original, staff view), or null while it loads. */
export function useThumb(evidenceId: string | null) {
  const cache = useContext(ThumbsContext);
  return useLoad(evidenceId ? `thumb:${evidenceId}` : null, (signal) => {
    const id = evidenceId!;
    if (!cache) return getEvidenceUrl(id, "original", signal);
    const hit = cache.get(id);
    if (hit && Date.now() - hit.at < FRESH_MS) return hit.url;
    // no abort signal: the link is shared by every picture of this file on the page
    const url = getEvidenceUrl(id, "original");
    cache.set(id, { at: Date.now(), url });
    url.catch(() => cache.delete(id));
    return url;
  });
}
