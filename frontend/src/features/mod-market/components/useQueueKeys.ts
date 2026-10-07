"use client";

import { useEffect, useRef } from "react";

import { navActionOf, type NavAction } from "../data";

/** Typing somewhere: the keys belong to the field. */
function typing(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return (
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.tagName === "SELECT" ||
    el.isContentEditable
  );
}

/**
 * The queue's keyboard (keys in data.ts `NAV_KEYS`, decisions in `DECISIONS`): nothing while a
 * field has the focus, a window is open or a modifier is held. `onKey` gets the other single keys
 * (a decision) and says whether it used it.
 */
export function useQueueKeys(handlers: {
  enabled: boolean;
  onNav: (action: NavAction) => void;
  onKey?: (key: string) => boolean;
}) {
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const h = ref.current;
      if (!h.enabled || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (typing(e.target)) return;
      if (document.querySelector('[role="dialog"],[role="alertdialog"]')) return;
      const action = navActionOf(e.key);
      if (action) {
        // Enter on a focused button or link is that control's own click.
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (action === "open" && e.key === "Enter" && (tag === "BUTTON" || tag === "A")) return;
        e.preventDefault();
        h.onNav(action);
        return;
      }
      if (e.key.length === 1 && h.onKey?.(e.key)) e.preventDefault();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
