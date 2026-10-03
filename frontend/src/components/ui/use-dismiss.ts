"use client";

import { useEffect, type RefObject } from "react";

/**
 * Closes a non-modal popover (account menus, the bell, the phone header's language pill) on Escape
 * or on a pointer press outside `ref` while `open`. Modal layers (the phone menu sheet, dialogs) do not use this: they
 * are built on the overlay core of `@/components/ui`, which owns Escape for the top-most
 * layer, the backdrop press, the focus trap and the scroll lock.
 * `onDismiss` should be stable (useCallback) so the listeners are not re-attached on every render.
 */
export function useDismiss(
  open: boolean,
  onDismiss: () => void,
  ref: RefObject<HTMLElement | null>,
): void {
  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      const root = ref.current;
      if (root && event.target instanceof Node && !root.contains(event.target)) onDismiss();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onDismiss();
    };

    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onDismiss, ref]);
}
