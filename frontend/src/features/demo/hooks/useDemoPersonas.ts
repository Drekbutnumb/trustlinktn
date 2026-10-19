"use client";

import { useEffect, useRef } from "react";

import { useResource, type DevPersona } from "@/lib/api";

import { personasResource } from "../api";
import { PROBE_RETRIES, PROBE_RETRY_MS } from "../data";

export function useDemoPersonas(): DevPersona[] | null {
  const { status, data, reload } = useResource(personasResource);
  const retries = useRef(0);

  useEffect(() => {
    if (status !== "error" || retries.current >= PROBE_RETRIES) return;
    const id = window.setTimeout(() => {
      retries.current += 1;
      reload().catch(() => {});
    }, PROBE_RETRY_MS);
    return () => window.clearTimeout(id);
  }, [status, reload]);

  return status === "ready" ? data : null;
}
