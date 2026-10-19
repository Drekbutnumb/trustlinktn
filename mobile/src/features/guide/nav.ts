import { ROUTES } from "@/lib/routes";

import { stepPath, type GuideContext, type GuideStep } from "./web/data";

export const NAV_WAIT_MS = 10_000;

export const AUTO_SETTLE_MS = 700;

export function appPathOf(step: GuideStep, ctx: GuideContext): string | null {
  return stepPath(step, ctx, "app");
}

function normalize(path: string): string {
  let bare = path.split(/[?#]/)[0] ?? "";
  try {
    bare = decodeURIComponent(bare);
  } catch {}
  return bare.replace(/\/+$/, "") || "/";
}

export function isAtPath(pathname: string, path: string): boolean {
  return normalize(pathname) === normalize(path);
}

const QUIET: readonly string[] = [ROUTES.checkout, ROUTES.signIn, ROUTES.signUp, "/verify-email"];

export function quietPage(pathname: string): boolean {
  const here = normalize(pathname);
  return QUIET.some((p) => here === p || here.startsWith(`${p}/`));
}
