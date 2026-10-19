import { usePathname } from "expo-router";
import { useCallback, useEffect, useState } from "react";

import { useMe } from "@/lib/api";

import { useGuideState } from "../hooks";
import { AUTO_SETTLE_MS, quietPage } from "../nav";
import type { GuideView } from "../web/machine";
import { guideStore } from "../web/store";
import { GuideTour } from "./GuideTour";
import { GuideWindows } from "./GuideWindows";

type TourView = Extract<GuideView, { kind: "tour" }>;

export function GuideHost() {
  const { isSignedIn, me } = useMe();
  const pathname = usePathname();
  const state = useGuideState();
  const userId = isSignedIn ? (me?.id ?? null) : null;

  useEffect(() => {
    guideStore.reset();
    if (userId) void guideStore.load();
  }, [userId]);

  const wantsAuto =
    !!userId && !state.autoShown && !!state.server?.auto_open && state.view.kind === "closed";
  useEffect(() => {
    if (!wantsAuto || quietPage(pathname)) return;
    const timer = setTimeout(() => guideStore.dispatch({ type: "auto" }), AUTO_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [wantsAuto, pathname]);

  const { server, view } = state;
  const touring = view.kind === "tour" ? view : null;
  const [leavingTour, setLeavingTour] = useState<TourView | null>(null);
  const [lastTour, setLastTour] = useState<TourView | null>(null);
  if (touring && touring !== lastTour) {
    setLastTour(touring);
    if (leavingTour) setLeavingTour(null);
  } else if (!touring && lastTour) {
    setLastTour(null);
    setLeavingTour(lastTour);
  }
  const onGone = useCallback(() => setLeavingTour(null), []);

  if (!userId || !server) return null;
  const shown = touring ?? leavingTour;
  return (
    <>
      {shown ? (
        <GuideTour
          key="guide-tour"
          server={server}
          chapter={shown.chapter}
          step={shown.step}
          quitting={touring ? shown.quitting : false}
          leaving={!touring}
          onGone={onGone}
        />
      ) : null}
      <GuideWindows server={server} view={view} />
    </>
  );
}
