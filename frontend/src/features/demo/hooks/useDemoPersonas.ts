"use client";

import { useEffect, useRef } from "react";

import { useResource, type DevPersona } from "@/lib/api";

import { personasResource } from "../api";
import { PROBE_RETRIES, PROBE_RETRY_MS } from "../data";

/**
 * The demo personas, or `null` while the box must stay hidden: not answered yet, demo tools
 * off (`404`, the backend's `APP_ENV=dev` + `DEMO_TOOLS` gate) or the backend unreachable.
 * A failed probe (backend still starting) is retried a few times; a 404 never is.
 */
export function useDemoPersonas(): DevPersona[] | null {
  const { status, data, reload } = useResource(personasResource);
  const retries = useRef(0);

  useEffect(() => {
    if (status !== "error" || retries.current >= PROBE_RETRIES) return;
    const id = window.setTimeout(() => {
      retries.current += 1;
      reload().catch(() => {
        // Still failing: the snapshot is `error` again and the next retry is scheduled.
      });
    }, PROBE_RETRY_MS);
    return () => window.clearTimeout(id);
  }, [status, reload]);

  return status === "ready" ? data : null;
}
