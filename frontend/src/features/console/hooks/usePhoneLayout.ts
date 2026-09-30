"use client";

import { useSyncExternalStore } from "react";

/**
 * Tailwind's `max-md` range (below 48 rem = 768 px): the widths where the phone drawing
 * (docs/design/landing-mobile.dc.html) applies. Same expression as the `max-md:` utilities,
 * so CSS and JS agree on where the phone layout starts.
 */
export const PHONE_MEDIA_QUERY = "(width < 48rem)";

function mediaQuery(): MediaQueryList | null {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return null;
  }
  return window.matchMedia(PHONE_MEDIA_QUERY);
}

function subscribe(onChange: () => void): () => void {
  const mq = mediaQuery();
  if (!mq) return () => {};
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

function getSnapshot(): boolean {
  return mediaQuery()?.matches ?? false;
}

function getServerSnapshot(): boolean {
  return false;
}

/**
 * `true` while the viewport is phone-width.
 *
 * Hydration-safe like `usePrefersReducedMotion`: the server and the first client render
 * both say `false`, the real width applies right after hydration and is followed live. The
 * console only uses it for the report phase, which never exists at first paint (a scan runs
 * after mount), so the desktop-first snapshot never shows the wrong layout.
 */
export function usePhoneLayout(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
