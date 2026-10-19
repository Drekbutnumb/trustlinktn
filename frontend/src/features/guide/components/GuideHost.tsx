"use client";

import { AnimatePresence } from "motion/react";
import { useEffect, useState } from "react";

import { usePathname } from "@/i18n";
import { useMe } from "@/lib/api";
import { ROUTES } from "@/lib/routes";

import { otherWindowOpen } from "../dom";
import { useGuideState } from "../hooks";
import { guideStore } from "../store";
import { GuideTour } from "./GuideTour";
import { GuideWindows } from "./GuideWindows";

export const AUTO_SETTLE_MS = 700;
const AUTO_RETRY_MS = 1000;
const AUTO_TRIES = 30;

export function quietPage(pathname: string): boolean {
  return [ROUTES.checkout, ROUTES.moderation].some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

export function GuideHost() {
  const { isSignedIn, me } = useMe();
  const pathname = usePathname();
  const state = useGuideState();
  const [userId, setUserId] = useState<string | null>(null);
  const seen = isSignedIn ? (me?.id ?? undefined) : null;
  if (seen !== undefined && seen !== userId) setUserId(seen);

  useEffect(() => {
    guideStore.reset();
    if (userId) void guideStore.load();
  }, [userId]);

  const wantsAuto =
    !!userId && !state.autoShown && !!state.server?.auto_open && state.view.kind === "closed";
  useEffect(() => {
    if (!wantsAuto || quietPage(pathname)) return;
    let tries = 0;
    let timer = window.setTimeout(function attempt() {
      if (otherWindowOpen()) {
        tries += 1;
        if (tries < AUTO_TRIES) timer = window.setTimeout(attempt, AUTO_RETRY_MS);
        return;
      }
      guideStore.dispatch({ type: "auto" });
    }, AUTO_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [wantsAuto, pathname]);

  const { server, view } = state;
  if (!userId || !server) return null;
  return (
    <>
      <GuideWindows server={server} view={view} />
      <AnimatePresence>
        {view.kind === "tour" ? (
          <GuideTour
            key="guide-tour"
            server={server}
            chapter={view.chapter}
            step={view.step}
            quitting={view.quitting}
          />
        ) : null}
      </AnimatePresence>
    </>
  );
}
