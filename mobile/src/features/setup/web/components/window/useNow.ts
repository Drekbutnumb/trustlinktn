// SYNCED FROM frontend/src/features/setup/components/window/useNow.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
"use client";

import { useEffect, useState } from "react";

/** `Date.now()`, refreshed every `intervalMs` while `active` (the code's 48 h, a retry delay). */
export function useNow(intervalMs: number, active = true): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs, active]);
  return now;
}
