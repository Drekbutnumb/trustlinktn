"use client";

import { useLayoutEffect, useRef } from "react";

import { cn } from "@/lib/utils";

/** What marks the active tab of a list (the ui `Tab`, links of a menu, the features' own tabs). */
export const ACTIVE_TAB_SELECTOR =
  '[aria-selected="true"],[aria-current="page"],[aria-current="true"],[data-state="active"],[aria-pressed="true"]';

export interface TabInkProps {
  /** The bar's look: its height, colour and corners (`h-0.5 bg-red`). */
  className?: string;
  /** Pixels the bar stays inside the tab on each side (a tab drawn with `after:inset-x-2`: 8). */
  inset?: number;
  /** Pixels the bar goes below the tab's bottom edge (onto the row's border line: 1). */
  drop?: number;
  /** Another way to find the active tab inside the list. */
  activeSelector?: string;
}

/**
 * The active tab's underline as one bar that glides from tab to tab (the console tabs, the feeds
 * of the home, the tabs of "Ma boutique" and of the moderation). Put it as the last child of the
 * tab list, which must be `relative`; the tabs drop their own active underline. It follows the
 * active tab by itself (attributes `aria-selected` / `aria-current` / `data-state`, and the list's
 * size), with `transform` only (`.tl-ink` in globals.css): no layout moves. Decorative.
 * It glides only from one tab to another (never on the first placement or a resize); under
 * reduced motion it never glides.
 *
 *   <div role="tablist" className="relative flex">…tabs…<TabInk className="h-[3px] bg-red" inset={14} drop={1} /></div>
 */
export function TabInk({
  className,
  inset = 0,
  drop = 0,
  activeSelector = ACTIVE_TAB_SELECTOR,
}: TabInkProps) {
  const inkRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const ink = inkRef.current;
    const list = ink?.parentElement;
    if (!ink || !list) return;
    // The tab the bar stands under: it glides only from one tab to another, never on the first
    // placement, a resize or a row that changes around it (those place it at once).
    let current: HTMLElement | null = null;

    const place = () => {
      const tab = Array.from(list.querySelectorAll<HTMLElement>(activeSelector)).find(
        (el) => el !== ink && el.offsetParent !== null,
      );
      if (!tab) {
        ink.style.opacity = "0";
        current = null;
        return;
      }
      const glide = current !== null && current !== tab && current.isConnected;
      current = tab;
      // offsets are measured from the list (its offset parent), the same in both directions; the
      // bar sits on the tab's bottom edge (a row that wraps keeps it under the right tab)
      let x = tab.offsetLeft;
      let y = tab.offsetTop;
      let parent = tab.offsetParent as HTMLElement | null;
      while (parent && parent !== list && list.contains(parent)) {
        x += parent.offsetLeft;
        y += parent.offsetTop;
        parent = parent.offsetParent as HTMLElement | null;
      }
      const width = Math.max(0, tab.offsetWidth - inset * 2);
      const top = y + tab.offsetHeight - ink.offsetHeight + drop;
      if (!glide) ink.style.transition = "none";
      ink.style.transform = `translate(${x + inset}px, ${top}px) scaleX(${width / 100})`;
      ink.style.opacity = "1";
      if (!glide) {
        // Commit the place without a transition, then let the next change glide.
        void ink.offsetWidth;
        ink.style.transition = "";
      }
    };

    place();
    const mutations = new MutationObserver(place);
    mutations.observe(list, {
      subtree: true,
      attributes: true,
      attributeFilter: ["aria-selected", "aria-current", "data-state", "aria-pressed"],
      childList: true,
    });
    const sizes = typeof ResizeObserver === "function" ? new ResizeObserver(place) : null;
    sizes?.observe(list);
    return () => {
      mutations.disconnect();
      sizes?.disconnect();
    };
  }, [inset, drop, activeSelector]);

  return (
    <span ref={inkRef} aria-hidden="true" data-slot="tab-ink" className={cn("tl-ink", className)} />
  );
}
