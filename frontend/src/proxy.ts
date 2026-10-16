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
  // Skip the API proxy (rewritten to the backend), Next internals and the files the site serves
  // (favicon.svg, fonts, images...), by their extension. Only those: a page address may hold a
  // dot (a nickname is letters, digits, "." and "_": `/profile/chic.shop`), and skipping every
  // dotted path left such a page without its locale, a 404 (src/app/__tests__/proxy.test.ts).
  matcher: [
    "/((?!api|health|_next|_vercel|.*\\.(?:svg|png|jpe?g|gif|webp|avif|ico|txt|xml|json|webmanifest|woff2?|ttf|otf|css|js|mjs|map|md|mp4|webm|pdf|wasm)$).*)",
  ],
};
