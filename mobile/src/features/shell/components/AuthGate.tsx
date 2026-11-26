import { router, useRootNavigationState, useSegments, type Href } from "expo-router";
import { useEffect } from "react";

import { useAuth } from "@/lib/auth";

import { gateTarget } from "../gate";

export function AuthGate() {
  const { status } = useAuth();
  const segments = useSegments();
  const ready = Boolean(useRootNavigationState()?.key);
  const first = segments[0];
  useEffect(() => {
    if (!ready) return;
    const href = gateTarget(status, first);
    if (href) router.replace(href as Href);
  }, [ready, status, first]);
  return null;
}
