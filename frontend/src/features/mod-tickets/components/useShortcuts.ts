"use client";

import { useEffect, useRef } from "react";

import { shortcutFor, type ShortcutId, type ShortcutScope } from "../data";

function typingIn(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  return !!target.closest("input, textarea, select");
}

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
