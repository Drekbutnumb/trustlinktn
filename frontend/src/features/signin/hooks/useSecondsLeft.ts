"use client";

import { useEffect, useState } from "react";

export interface Wait {
  until: number;
  at: number;
}

export function waitFor(seconds: number, now: number = Date.now()): Wait {
  return { until: now + seconds * 1000, at: now };
}

export function useSecondsLeft(wait: Wait | null): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    if (!wait) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [wait]);
  if (!wait) return 0;
  return Math.max(0, Math.ceil((wait.until - Math.max(now, wait.at)) / 1000));
}
