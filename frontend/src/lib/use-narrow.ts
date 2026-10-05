"use client";

import { useSyncExternalStore } from "react";

/**
 * Is the viewport at most `px` wide? For pieces that must move (not just restyle) on a phone,
 * e.g. a page's own bar that leaves the title row for the top of the page: rendering it once in
 * the right place keeps one element (one test id, one tab stop). The server and the first render
 * say "wide".
 */
export function useNarrow(px: number): boolean {
  const query = `(max-width: ${px}px)`;
  return useSyncExternalStore(
    (onChange) => {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") return () => {};
      const mq = window.matchMedia(query);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () =>
      typeof window !== "undefined" && typeof window.matchMedia === "function"
        ? window.matchMedia(query).matches
        : false,
    () => false,
  );
}
