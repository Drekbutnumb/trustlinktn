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

/** How long a page settles before the guide opens by itself. */
export const AUTO_SETTLE_MS = 700;
/** While another window of the page is open, the guide looks again this often, this many times. */
const AUTO_RETRY_MS = 1000;
const AUTO_TRIES = 30;

/** Pages the guide never opens on by itself: the ordering steps and the moderators' pages. */
export function quietPage(pathname: string): boolean {
  return [ROUTES.checkout, ROUTES.moderation].some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

/**
 * The guide "Premiers pas" (docs/contracts/guide.md), mounted once next to the app frame:
 * signed-in accounts only. It loads where the account's guide stands (`GET /me/guide`), opens by
 * itself when the server says so (once the page settled, never on the ordering steps or the
 * moderators' pages, never over another window), and draws the window or the step on screen.
 * The account menu, Paramètres › Aide and "Ma boutique" open it through `useGuide()`.
 */
export function GuideHost() {
  const { isSignedIn, me } = useMe();
  const pathname = usePathname();
  const state = useGuideState();
  // The account the guide belongs to. A profile reloading (`me` null for a moment while still
  // signed in) keeps it: only signing out or another account starts the guide over.
  const [userId, setUserId] = useState<string | null>(null);
  const seen = isSignedIn ? (me?.id ?? undefined) : null;
  if (seen !== undefined && seen !== userId) setUserId(seen);

  // another account (or none): forget, then load
  useEffect(() => {
    guideStore.reset();
    if (userId) void guideStore.load();
  }, [userId]);

  // opens by itself, once the page settled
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
