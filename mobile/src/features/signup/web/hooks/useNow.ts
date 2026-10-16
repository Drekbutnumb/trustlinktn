// SYNCED FROM frontend/src/features/signup/hooks/useNow.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
"use client";

import { useEffect, useState } from "react";

/** `Date.now()`, refreshed every `intervalMs` (countdowns: code expiry, resend, rate limit). */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** Whole seconds left until `at` (0 when past or null). */
export function secondsUntil(at: number | null, now: number): number {
  return at ? Math.max(0, Math.ceil((at - now) / 1000)) : 0;
}

/** `m:ss` (4:32, 0:05). */
export function formatClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}
