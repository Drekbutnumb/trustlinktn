/**
 * What the hub's box recognised: a copy of the website's one classifier
 * (frontend/src/lib/scan/detect.ts, buyer mode only) and of the demo inputs its "Essayer :" chips
 * use (frontend/src/lib/demo.ts). Pure, no React, no network: the backend stays the authority.
 *
 * Kept here by hand because the sync copies only a feature's own website files; once
 * `@/lib/scan` is synced into the app, this file goes and the hub imports it from there.
 */

export type DetectedKind = "link" | "phone" | "unknown";

export interface Detection {
  kind: DetectedKind;
  /** What to send to the API: E.164 for a number (`+216XXXXXXXX`), the trimmed text otherwise. */
  value: string;
  /** What the reader sees (a number as `+216 XX XXX XXX`). */
  display: string;
}

const TUNISIA_COUNTRY_CODE = "216";
const NATIONAL_LENGTH = 8;
const PHONE_CHARS = /^[\d\s+().-]+$/;
/** `wa.me/216…` and `api.whatsapp.com/send?phone=216…` carry a number, not a store. */
const WHATSAPP_LINK = /(?:wa\.me\/|whatsapp\.com\/send\?(?:[^#]*&)?phone=)\+?(\d{8,15})/;
/** The website's link platforms (first match wins): any of them is a store link. */
const PLATFORM_TESTS: readonly ((lower: string) => boolean)[] = [
  (t) => t.includes("instagram") || t.includes("instagr.am"),
  (t) => t.includes("tiktok"),
  (t) => /\bfb\.(?:me|com|watch)\b/.test(t),
  (t) => t.includes("facebook"),
  (t) => t.includes("tayara"),
];

function nationalDigits(raw: string): string | null {
  const text = raw.trim();
  if (!PHONE_CHARS.test(text)) return null;
  const digits = text.replace(/\D/g, "");
  const hasPlus = text.startsWith("+");
  if (digits.startsWith(`00${TUNISIA_COUNTRY_CODE}`)) return digits.slice(5);
  if (digits.startsWith("0")) return null;
  if (digits.startsWith(TUNISIA_COUNTRY_CODE) && (hasPlus || digits.length > NATIONAL_LENGTH)) {
    return digits.slice(TUNISIA_COUNTRY_CODE.length);
  }
  if (hasPlus) return null;
  return digits;
}

/** A complete Tunisian number (eight national digits, `+216` / `00216` optional), or `null`. */
export function parseTunisianPhone(raw: string): { e164: string; display: string } | null {
  const national = nationalDigits(raw);
  if (national === null || national.length !== NATIONAL_LENGTH) return null;
  return {
    e164: `+${TUNISIA_COUNTRY_CODE}${national}`,
    display: `+${TUNISIA_COUNTRY_CODE} ${national.slice(0, 2)} ${national.slice(2, 5)} ${national.slice(5)}`,
  };
}

/**
 * What the pasted text is (buyer mode): a platform link first, then a number (typed or inside a
 * WhatsApp link), then any other link; `null` for an empty box.
 */
export function detect(text: string): Detection | null {
  const raw = text.trim();
  if (raw === "") return null;
  const lower = raw.toLowerCase();
  const whatsapp = WHATSAPP_LINK.exec(lower);
  const phone = parseTunisianPhone(raw) ?? (whatsapp ? parseTunisianPhone(whatsapp[1]) : null);
  if (PLATFORM_TESTS.some((test) => test(lower))) return { kind: "link", value: raw, display: raw };
  if (phone) return { kind: "phone", value: phone.e164, display: phone.display };
  if (lower.includes(".") || lower.includes("/")) return { kind: "link", value: raw, display: raw };
  return { kind: "unknown", value: raw, display: raw };
}

/** The hub's three kinds: a store link, a number (never answered in place), or words to search. */
export type HubKind = "store" | "number" | "words";

export function hubKindOf(text: string): HubKind | null {
  const found = detect(text);
  if (!found) return null;
  return found.kind === "link" ? "store" : found.kind === "phone" ? "number" : "words";
}

/**
 * The demo seed's inputs the "Essayer :" chips type (fictional `*.demo` stores and a number nobody
 * reported; frontend/src/lib/demo.ts). A number never travels in a link.
 */
export const DEMO_STORE_RESOLVED = "instagram.com/chic.store.demo";
export const DEMO_NUMBER_ANY = "+216 22 123 456";
