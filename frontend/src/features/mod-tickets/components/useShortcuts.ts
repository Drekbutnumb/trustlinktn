"use client";

import { useEffect, useRef } from "react";

import { shortcutFor, type ShortcutId, type ShortcutScope } from "../data";

/** Typing in a field, a select or an editable box: letters are text, not shortcuts. */
function typingIn(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return !!target.closest("input, textarea, select");
}

/**
 * The page's keys (SHORTCUTS in data.ts) for one scope: the list (J / K / Enter / "/") or the open
 * case (R, T, A, S, H, Esc). Off while a dialog is open, while typing, and with Ctrl / Alt / Cmd.
 */
export function useShortcuts(
  scope: ShortcutScope,
  on: Partial<Record<ShortcutId, () => void>>,
  enabled = true,
): void {
  const handlers = useRef(on);
  useEffect(() => {
    handlers.current = on;
  });
  useEffect(() => {
    if (!enabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (typingIn(e.target)) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const id = shortcutFor(e.key, scope);
      if (!id) return;
      const run = handlers.current[id];
      if (!run) return;
      // Enter on a focused button or link already does what it says.
      if (
        e.key === "Enter" &&
        e.target instanceof HTMLElement &&
        e.target.closest("button, a, [role='button']")
      )
        return;
      e.preventDefault();
      run();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [scope, enabled]);
}
