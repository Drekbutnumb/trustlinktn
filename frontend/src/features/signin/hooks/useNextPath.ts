"use client";

/**
 * The `?next=` path of the sign-in page (src/lib/auth/guard.tsx sends signed-out visitors here
 * with it), validated by `nextPath()`: an app path, or `null` for the home page. Read from
 * `window.location` without `useSearchParams` (which would need a Suspense boundary around the
 * whole card); nothing on the server.
 */
import { useSyncExternalStore } from "react";

import { NEXT_PARAM } from "@/lib/auth/guard";

import { nextPath } from "../components/card/logic";

function subscribe(onChange: () => void): () => void {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
}

const readNext = () => new URLSearchParams(window.location.search).get(NEXT_PARAM);
const noNext = () => null;

export function useNextPath(): string | null {
  return nextPath(useSyncExternalStore(subscribe, readNext, noNext));
}
