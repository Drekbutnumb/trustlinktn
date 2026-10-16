/**
 * Fonts of the design (docs/decisions.md, "Frontend design"):
 * Space Grotesk (headings, numbers), IBM Plex Sans (text), JetBrains Mono
 * (scanned data, logs, ids), IBM Plex Sans Arabic (Arabic).
 *
 * Served by the site itself (public/fonts, rules in src/styles/fonts.css): no request to Google
 * Fonts, so a build and the demo work without the internet. `fontClassName` (put it on <html>)
 * declares one CSS variable per face:
 *   --font-face-display, --font-face-sans, --font-face-mono, --font-face-arabic
 *
 * src/app/globals.css composes the public tokens from those faces:
 *   --font-display, --font-sans, --font-mono, --font-arabic
 * (Tailwind: font-display, font-sans, font-mono, font-arabic). In [dir="rtl"]
 * the Arabic face is placed first in --font-sans and --font-display, so
 * nothing else is needed for the Arabic locale.
 *
 * Usage (root layout):
 *   import { fontClassName, fontPreloads } from "@/styles/fonts";
 *   <html className={fontClassName} ...>
 *   <head>{fontPreloads(locale).map((href) => <link key={href} rel="preload" ... />)}</head>
 */

/** Class list for <html>: declares the four `--font-face-*` variables (src/styles/fonts.css). */
export const fontClassName = "tl-fonts";

/** The files every page needs at once (latin text, headings, data); Arabic adds its own face. */
const LATIN_PRELOADS = [
  "/fonts/ibm-plex-sans-latin.woff2",
  "/fonts/space-grotesk-latin.woff2",
  "/fonts/jetbrains-mono-latin.woff2",
] as const;

const ARABIC_PRELOADS = [
  "/fonts/ibm-plex-sans-arabic-500-arabic.woff2",
  "/fonts/ibm-plex-sans-arabic-600-arabic.woff2",
] as const;

/** The font files the root layout preloads for a locale (`<link rel="preload" as="font">`). */
export function fontPreloads(locale: string): readonly string[] {
  return locale === "ar" ? [...ARABIC_PRELOADS, ...LATIN_PRELOADS] : LATIN_PRELOADS;
}

/** Names of the CSS variables declared on <html> (raw faces). */
export const fontFaceVariables = {
  display: "--font-face-display",
  sans: "--font-face-sans",
  mono: "--font-face-mono",
  arabic: "--font-face-arabic",
} as const;

/** Names of the public font tokens composed in globals.css. */
export const fontVariables = {
  display: "--font-display",
  sans: "--font-sans",
  mono: "--font-mono",
  arabic: "--font-arabic",
} as const;
