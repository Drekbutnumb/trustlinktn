/**
 * The website's four faces (frontend/src/styles/fonts.ts): Space Grotesk (headings, numbers),
 * IBM Plex Sans (text), JetBrains Mono (scanned data, ids), IBM Plex Sans Arabic (Arabic: it
 * replaces the display and text faces when the app is in Arabic, like `[dir="rtl"]` on the web).
 */
import {
  IBMPlexSans_400Regular,
  IBMPlexSans_500Medium,
  IBMPlexSans_600SemiBold,
  IBMPlexSans_700Bold,
} from "@expo-google-fonts/ibm-plex-sans";
import {
  IBMPlexSansArabic_400Regular,
  IBMPlexSansArabic_500Medium,
  IBMPlexSansArabic_600SemiBold,
  IBMPlexSansArabic_700Bold,
} from "@expo-google-fonts/ibm-plex-sans-arabic";
import {
  JetBrainsMono_400Regular,
  JetBrainsMono_500Medium,
  JetBrainsMono_700Bold,
} from "@expo-google-fonts/jetbrains-mono";
import {
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold,
} from "@expo-google-fonts/space-grotesk";

export const FONT_FILES = {
  IBMPlexSans_400Regular,
  IBMPlexSans_500Medium,
  IBMPlexSans_600SemiBold,
  IBMPlexSans_700Bold,
  IBMPlexSansArabic_400Regular,
  IBMPlexSansArabic_500Medium,
  IBMPlexSansArabic_600SemiBold,
  IBMPlexSansArabic_700Bold,
  JetBrainsMono_400Regular,
  JetBrainsMono_500Medium,
  JetBrainsMono_700Bold,
  SpaceGrotesk_500Medium,
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold,
};

export type FontFace = "display" | "sans" | "mono";
export type FontWeight = 400 | 500 | 600 | 700;

const FAMILIES: Record<
  FontFace | "arabic",
  Partial<Record<FontWeight, keyof typeof FONT_FILES>>
> = {
  display: {
    500: "SpaceGrotesk_500Medium",
    600: "SpaceGrotesk_600SemiBold",
    700: "SpaceGrotesk_700Bold",
  },
  sans: {
    400: "IBMPlexSans_400Regular",
    500: "IBMPlexSans_500Medium",
    600: "IBMPlexSans_600SemiBold",
    700: "IBMPlexSans_700Bold",
  },
  mono: {
    400: "JetBrainsMono_400Regular",
    500: "JetBrainsMono_500Medium",
    700: "JetBrainsMono_700Bold",
  },
  arabic: {
    400: "IBMPlexSansArabic_400Regular",
    500: "IBMPlexSansArabic_500Medium",
    600: "IBMPlexSansArabic_600SemiBold",
    700: "IBMPlexSansArabic_700Bold",
  },
};

const ORDER: FontWeight[] = [400, 500, 600, 700];

/** The loaded family for a face and weight (the nearest weight the face has). */
export function fontFamily(face: FontFace, weight: FontWeight, arabic: boolean): string {
  const set = FAMILIES[arabic && face !== "mono" ? "arabic" : face];
  if (set[weight]) return set[weight]!;
  const near = [...ORDER].sort((a, b) => Math.abs(a - weight) - Math.abs(b - weight));
  for (const w of near) if (set[w]) return set[w]!;
  return "System";
}

/** Arabic letters (the Arabic blocks and their presentation forms). */
const ARABIC_LETTERS = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

/** Whether some words hold Arabic letters. */
export function hasArabic(text: string | null | undefined): boolean {
  return !!text && ARABIC_LETTERS.test(text);
}

/**
 * The family for a face, its weight and the words it draws. Arabic replaces the display and text
 * faces when the app is in Arabic; JetBrains Mono has no Arabic letters, so mono words that hold
 * some ("د.ت", an Arabic weekday in a date) take the Arabic face, as the website's mono stack falls
 * back to IBM Plex Sans Arabic (a phone does not fall back letter by letter: the unit came out as
 * another letter, unjoined).
 */
export function familyFor(
  face: FontFace,
  weight: FontWeight,
  rtl: boolean,
  words: string | null,
): string {
  if (face === "mono" && hasArabic(words)) return fontFamily("sans", weight, true);
  return fontFamily(face, weight, rtl);
}
