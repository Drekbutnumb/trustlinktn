import createMiddleware from "next-intl/middleware";

import { routing } from "@/i18n/routing";

/**
 * Locale routing (Next.js 16 `proxy.ts`, the renamed `middleware.ts`): `/` serves French,
 * `/ar/...` and `/en/...` the other locales, `/fr/...` redirects to the unprefixed path.
 *
 * The URL alone decides (`localeDetection: false` in src/i18n/routing.ts): `/` is always French,
 * neither the browser language nor the `NEXT_LOCALE` cookie redirects it. next-intl still writes
 * that cookie on a locale switch, but never reads it for routing.
 */
export default createMiddleware(routing);

export const config = {
  // Skip the API proxy (rewritten to the backend), Next internals and files with an extension
  // (favicon.svg, images, fonts...).
  matcher: ["/((?!api|health|_next|_vercel|.*\\..*).*)"],
};
