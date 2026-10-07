"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useMemo } from "react";

import { usePathname, useRouter } from "@/i18n";

/**
 * The section's state lives in the address (`?part=watcher&id=…&status=open`) so a link opens the
 * same part, filter and case. `set` changes some keys (null removes one) and keeps the others.
 */
export function useAiQuery() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const get = useCallback((key: string) => params.get(key), [params]);
  const set = useCallback(
    (patch: Record<string, string | number | null | undefined>, reset = false) => {
      const next = reset ? new URLSearchParams() : new URLSearchParams(params.toString());
      for (const [k, v] of Object.entries(patch)) {
        if (v == null || v === "") next.delete(k);
        else next.set(k, String(v));
      }
      const qs = next.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );
  return useMemo(() => ({ get, set }), [get, set]);
}
