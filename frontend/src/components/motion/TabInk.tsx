"use client";

import { useLayoutEffect, useRef } from "react";

import { cn } from "@/lib/utils";

export const ACTIVE_TAB_SELECTOR =
  '[aria-selected="true"],[aria-current="page"],[aria-current="true"],[data-state="active"],[aria-pressed="true"]';

export interface TabInkProps {
  className?: string;
  inset?: number;
  drop?: number;
  activeSelector?: string;
}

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
