"use client";

import { useLinkStatus } from "next/link";
import { useId, useLayoutEffect, useRef } from "react";

import { orphanLinkPending, reportLinkPending } from "@/lib/navigation-pending";

/**
 * Invisible child of every `Link` (src/i18n/navigation.ts): Next's `useLinkStatus()` only
 * answers inside the link that started the navigation, so each link reports its own status to
 * the shared store (`@/lib/navigation-pending`) that drives the scan line of the layout.
 * Renders nothing. A link to a prefetched page never becomes pending (instant navigation).
 *
 * Layout effects, not passive ones: they run in the commit that shows the new page, so the line
 * starts fading out with the page transition (passive effects wait until it has started).
 */
export function LinkPendingReporter() {
  const { pending } = useLinkStatus();
  const id = useId();
  // Set by the first effect's cleanup, which runs before the second one's when the link unmounts.
  const unmounting = useRef(false);

  useLayoutEffect(() => {
    unmounting.current = false;
    return () => {
      unmounting.current = true;
    };
  }, []);

  useLayoutEffect(() => {
    if (!pending) return;
    reportLinkPending(id, true);
    return () => {
      // Unmounted mid-navigation (a sheet that closes on click, the old page's links): the store
      // keeps it pending until the new page's location shows up.
      if (unmounting.current) orphanLinkPending(id);
      else reportLinkPending(id, false);
    };
  }, [id, pending]);

  return null;
}
