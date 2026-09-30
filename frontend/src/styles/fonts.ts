/**
 * Fonts of the design (docs/decisions.md, "Frontend design"):
 * Space Grotesk (headings, numbers), IBM Plex Sans (text), JetBrains Mono
 * (scanned data, logs, ids), IBM Plex Sans Arabic (Arabic).
 *
 * next/font self-hosts them and declares one CSS variable per face on the
 * element that carries `fontClassName` (put it on <html>):
 *   --font-face-display, --font-face-sans, --font-face-mono, --font-face-arabic
 *
 * src/app/globals.css composes the public tokens from those faces:
 *   --font-display, --font-sans, --font-mono, --font-arabic
 * (Tailwind: font-display, font-sans, font-mono, font-arabic). In [dir="rtl"]
 * the Arabic face is placed first in --font-sans and --font-display, so
 * nothing else is needed for the Arabic locale.
 *
 * Usage (root layout):
 *   import { fontClassName } from "@/styles/fonts";
 *   <html className={fontClassName} ...>
 */
import {
  IBM_Plex_Sans,
  IBM_Plex_Sans_Arabic,
  JetBrains_Mono,
  Space_Grotesk,
} from "next/font/google";

export const spaceGrotesk = Space_Grotesk({
  subsets: ["latin", "latin-ext"],
  weight: ["500", "600", "700"],
  display: "swap",
  variable: "--font-face-display",
});

export const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-face-sans",
});

export const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-face-mono",
});

export const ibmPlexSansArabic = IBM_Plex_Sans_Arabic({
  subsets: ["arabic", "latin"],
  weight: ["500", "600"],
  display: "swap",
  variable: "--font-face-arabic",
});

/** Class list for <html>: declares the four `--font-face-*` variables. */
export const fontClassName = [
  spaceGrotesk.variable,
  ibmPlexSans.variable,
  jetbrainsMono.variable,
  ibmPlexSansArabic.variable,
].join(" ");

/** Names of the CSS variables declared by next/font (raw faces). */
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
