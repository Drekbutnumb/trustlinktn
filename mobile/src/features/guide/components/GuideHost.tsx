/**
 * The guide "Premiers pas" on the phone (docs/contracts/guide.md section 3), mounted once beside
 * the navigator: signed-in accounts only. It loads where the account's guide stands
 * (`GET /me/guide`, the same state as the website's: a step reached here is the step the website
 * resumes), opens by itself when the server says so (once the screen settled, never on the
 * ordering screen or the sign-in screens), and draws the window or the step on screen. The Profil
 * hub, Paramètres › Aide and "Ma boutique" open it through `useGuide()`.
 */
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

  // another account (or none): forget, then load
  useEffect(() => {
    guideStore.reset();
    if (userId) void guideStore.load();
  }, [userId]);

  // opens by itself, once the screen settled
  const wantsAuto =
    !!userId && !state.autoShown && !!state.server?.auto_open && state.view.kind === "closed";
  useEffect(() => {
    if (!wantsAuto || quietPage(pathname)) return;
    const timer = setTimeout(() => guideStore.dispatch({ type: "auto" }), AUTO_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [wantsAuto, pathname]);

  // the tour fades out when it ends (its last step stays drawn while it does)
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
