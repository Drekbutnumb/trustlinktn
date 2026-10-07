"use client";

import { useEffect, useRef } from "react";

import { actionOfKey, type AiPart, type KeyAction } from "../data";

/** Typing in a field, or a dialog is open: the page's keys stay quiet. */
function busy(target: EventTarget | null): boolean {
  if (
    typeof document !== "undefined" &&
    document.querySelector('[role="dialog"],[role="alertdialog"]')
  )
    return true;
  const el = target as HTMLElement | null;
  if (!el || !el.tagName) return false;
  return (
    el.isContentEditable ||
    el.tagName === "INPUT" ||
    el.tagName === "TEXTAREA" ||
    el.tagName === "SELECT"
  );
}

/**
 * The part's keys (SHORTCUTS in data.ts): each one calls its handler. Modifier keys and keys typed
 * in a field are ignored.
 */
export function useListKeys(
  part: AiPart,
  handlers: Partial<Record<KeyAction, () => void>>,
  enabled = true,
) {
  // the latest handlers, without re-binding the listener at each render
  const ref = useRef(handlers);
  useEffect(() => {
    ref.current = handlers;
  });
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || busy(e.target)) return;
      const action = actionOfKey(part, e.key);
      const run = action ? ref.current[action] : undefined;
      if (!run) return;
      e.preventDefault();
      run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [part, enabled]);
}
