"use client";

import { useLinkStatus } from "next/link";
import { useId, useLayoutEffect, useRef } from "react";

import { orphanLinkPending, reportLinkPending } from "@/lib/navigation-pending";

export function LinkPendingReporter() {
  const { pending } = useLinkStatus();
  const id = useId();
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
      if (unmounting.current) orphanLinkPending(id);
      else reportLinkPending(id, false);
    };
  }, [id, pending]);

  return null;
}
