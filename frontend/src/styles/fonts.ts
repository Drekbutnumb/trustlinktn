export const fontClassName = "tl-fonts";

const LATIN_PRELOADS = [
  "/fonts/ibm-plex-sans-latin.woff2",
  "/fonts/space-grotesk-latin.woff2",
  "/fonts/jetbrains-mono-latin.woff2",
] as const;

const ARABIC_PRELOADS = [
  "/fonts/ibm-plex-sans-arabic-500-arabic.woff2",
  "/fonts/ibm-plex-sans-arabic-600-arabic.woff2",
] as const;

export function fontPreloads(locale: string): readonly string[] {
  return locale === "ar" ? [...ARABIC_PRELOADS, ...LATIN_PRELOADS] : LATIN_PRELOADS;
}

export const fontFaceVariables = {
  display: "--font-face-display",
  sans: "--font-face-sans",
  mono: "--font-face-mono",
  arabic: "--font-face-arabic",
} as const;

export const fontVariables = {
  display: "--font-display",
  sans: "--font-sans",
  mono: "--font-mono",
  arabic: "--font-arabic",
} as const;
