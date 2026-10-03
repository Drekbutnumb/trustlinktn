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
