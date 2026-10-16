/**
 * Where the guide's steps are on the phone (pure, tested): a step's screen is the website's path
 * read by the app (`stepPath(step, ctx, "app")`: `/claim` is the Réclamer tab), the screen shown
 * is Expo Router's pathname (the URL without its groups: `/check`, `/dashboard`, `/stores/chic`).
 */
import { ROUTES } from "@/lib/routes";

import { stepPath, type GuideContext, type GuideStep } from "./web/data";

/** How long a screen may take to open before the step shows anyway (a cold bundle is slow). */
export const NAV_WAIT_MS = 10_000;

/** How long a screen settles before the guide opens by itself (the website's `AUTO_SETTLE_MS`). */
export const AUTO_SETTLE_MS = 700;

/** The step's screen in the app (`null`: it cannot be built, e.g. a store page without a slug). */
export function appPathOf(step: GuideStep, ctx: GuideContext): string | null {
  return stepPath(step, ctx, "app");
}

function normalize(path: string): string {
  let bare = path.split(/[?#]/)[0] ?? "";
  try {
    bare = decodeURIComponent(bare);
  } catch {
    // a path with a stray "%": compared as written
  }
  return bare.replace(/\/+$/, "") || "/";
}

/** The screen shown is the step's (the same path; a query never makes another screen here). */
export function isAtPath(pathname: string, path: string): boolean {
  return normalize(pathname) === normalize(path);
}

/**
 * Screens the guide never opens on by itself: the ordering steps (contract section 3) and the
 * sign-in screens (the account changes under them: the guide waits for the next screen).
 */
const QUIET: readonly string[] = [ROUTES.checkout, ROUTES.signIn, ROUTES.signUp, "/verify-email"];

export function quietPage(pathname: string): boolean {
  const here = normalize(pathname);
  return QUIET.some((p) => here === p || here.startsWith(`${p}/`));
}
