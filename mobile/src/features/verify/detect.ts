// A COPY OF frontend/src/lib/scan/detect.ts (the website's one classifier of the paste box), kept
// byte for byte below this header: the sync copies only a feature's own website files. Once
// `src/lib/scan` is synced into the app (scripts/sync-shared.mjs FILES), this file goes and the
// feature imports `@/lib/scan`. Never edit the code here: change the website's file.
/**
 * Input detection of the paste box: the one classifier of the app (pure
 * functions, no React, no network). The hero uses it live while the visitor
 * types ("Détecté :" chip, `+216` formatting); the scan console uses it for the
 * "Essayer :" example chips, retries and permalinks that come without a detection.
 *
 * Buyer mode: Instagram, TikTok (and vm./vt.tiktok share links), Facebook (and
 * fb.me / fb.com / fb.watch share links), Tayara, a Tunisian phone number, any
 * other link, or unknown. Store mode: a full Tunisian number only (a store checks
 * a buyer by their exact number, never a partial search).
 *
 * Numbers are formatted as `+216 XX XXX XXX` while typing and sent as E.164.
 * The backend stays the authority (it answers `invalid_identifier`), so the
 * rules here are deliberately lenient: eight national digits, any first digit.
 *
 * Adding a link platform = one entry in `PLATFORM_RULES` (its name becomes part
 * of `LinkPlatform`) plus its label under `scanner.detected.kinds.<platform>` in
 * the three message catalogs (a missing label is a type error).
 */

/** Who is checking: a buyer (store links or numbers) or a verified store (a buyer's number). */
export type ScanMode = "buyer" | "store";

/** What the paste box recognised. */
export type DetectedKind = "link" | "phone" | "unknown";

interface PlatformRule {
  platform: string;
  /** Receives the trimmed, lower-cased text. */
  test: (lower: string) => boolean;
}

/** Link platforms in priority order (first match wins). */
export const PLATFORM_RULES = [
  { platform: "instagram", test: (t) => t.includes("instagram") || t.includes("instagr.am") },
  { platform: "tiktokShare", test: (t) => /\bv[mt]\.tiktok\.com\b/.test(t) },
  { platform: "tiktok", test: (t) => t.includes("tiktok") },
  { platform: "facebookShare", test: (t) => /\bfb\.(?:me|com|watch)\b/.test(t) },
  { platform: "facebook", test: (t) => t.includes("facebook") },
  { platform: "tayara", test: (t) => t.includes("tayara") },
] as const satisfies readonly PlatformRule[];

/** Where a recognised link comes from: a rule's name, or `link` for any other address. */
export type LinkPlatform = (typeof PLATFORM_RULES)[number]["platform"] | "link";

/** Everything the "Détecté :" chip and the console's platform tag can name. */
export type DetectedPlatform = LinkPlatform | "phone";

/** Every platform code, for validation (labels under `scanner.detected.kinds.<code>`). */
export const PLATFORM_CODES: readonly DetectedPlatform[] = [
  ...PLATFORM_RULES.map((rule) => rule.platform),
  "link",
  "phone",
];

export function isDetectedPlatform(value: unknown): value is DetectedPlatform {
  return typeof value === "string" && (PLATFORM_CODES as readonly string[]).includes(value);
}

export interface Detection {
  kind: DetectedKind;
  /** `null` when nothing was recognised. */
  platform: DetectedPlatform | null;
  /** What to send to the API: E.164 for a number (`+216XXXXXXXX`), the trimmed text otherwise. */
  value: string;
  /** What the visitor sees in the box (a number is shown as `+216 XX XXX XXX`). */
  display: string;
}

export const TUNISIA_COUNTRY_CODE = "216";
export const NATIONAL_LENGTH = 8;

/** Characters a number can be typed with: digits, spaces, "+", dots, dashes, parentheses. */
const PHONE_CHARS = /^[\d\s+().-]+$/;

/** `wa.me/216…` and `api.whatsapp.com/send?phone=216…` carry a number, not a store. */
const WHATSAPP_LINK = /(?:wa\.me\/|whatsapp\.com\/send\?(?:[^#]*&)?phone=)\+?(\d{8,15})/;

export interface TunisianPhone {
  /** The eight national digits. */
  national: string;
  /** `+216XXXXXXXX`: what the API receives. */
  e164: string;
  /** `+216 XX XXX XXX`: what the visitor sees. */
  display: string;
}

/**
 * The national digits typed so far (possibly fewer than eight), or `null` when
 * the text is not a Tunisian number in the making (letters, a foreign prefix).
 */
function nationalDigits(raw: string): string | null {
  const text = raw.trim();
  if (!PHONE_CHARS.test(text)) return null;
  const digits = text.replace(/\D/g, "");
  const hasPlus = text.startsWith("+");
  if (digits.startsWith(`00${TUNISIA_COUNTRY_CODE}`)) return digits.slice(5);
  // No Tunisian number starts with 0: either a foreign 00 prefix or "00216" still being typed.
  if (digits.startsWith("0")) return null;
  if (digits.startsWith(TUNISIA_COUNTRY_CODE) && (hasPlus || digits.length > NATIONAL_LENGTH)) {
    return digits.slice(TUNISIA_COUNTRY_CODE.length);
  }
  if (hasPlus) return null;
  return digits;
}

/** `+216 XX XXX XXX`, cut where the typing stopped. */
function displayNational(national: string): string {
  const groups = [national.slice(0, 2), national.slice(2, 5), national.slice(5, 8)].filter(Boolean);
  return [`+${TUNISIA_COUNTRY_CODE}`, ...groups].join(" ");
}

/** A complete Tunisian number (eight national digits, `+216` / `00216` optional), or `null`. */
export function parseTunisianPhone(raw: string): TunisianPhone | null {
  const national = nationalDigits(raw);
  if (national === null || national.length !== NATIONAL_LENGTH) return null;
  return {
    national,
    e164: `+${TUNISIA_COUNTRY_CODE}${national}`,
    display: displayNational(national),
  };
}

/**
 * Formats the box while the visitor types: digits become `+216 XX XXX XXX` as
 * soon as they are typed; links, foreign prefixes and over-long numbers are left
 * untouched so the detection can say "unknown" honestly. Pass the previous value
 * so that erasing the last national digit empties the box instead of leaving a
 * bare `+216`.
 */
export function formatPhoneInput(raw: string, previous?: string): string {
  if (raw === "" || !/\d/.test(raw)) return raw;
  const national = nationalDigits(raw);
  if (national === null || national.length > NATIONAL_LENGTH) return raw;
  if (national === "") {
    const deleting = previous !== undefined && raw.length < previous.length;
    return deleting ? "" : `+${TUNISIA_COUNTRY_CODE}`;
  }
  return displayNational(national);
}

function phoneDetection(phone: TunisianPhone): Detection {
  return { kind: "phone", platform: "phone", value: phone.e164, display: phone.display };
}

function linkDetection(platform: LinkPlatform, value: string): Detection {
  return { kind: "link", platform, value, display: value };
}

function unknownDetection(value: string): Detection {
  return { kind: "unknown", platform: null, value, display: value };
}

/**
 * What the pasted text is. `null` for an empty box (nothing to scan).
 * Store mode accepts numbers only; buyer mode recognises platforms first, then
 * numbers (typed or inside a WhatsApp link), then any other link.
 */
export function detect(text: string, mode: ScanMode): Detection | null {
  const raw = text.trim();
  if (raw === "") return null;
  const lower = raw.toLowerCase();

  const whatsapp = WHATSAPP_LINK.exec(lower);
  const phone = parseTunisianPhone(raw) ?? (whatsapp ? parseTunisianPhone(whatsapp[1]) : null);

  if (mode === "store") return phone ? phoneDetection(phone) : unknownDetection(raw);

  const rule = PLATFORM_RULES.find((r) => r.test(lower));
  if (rule) return linkDetection(rule.platform, raw);
  if (phone) return phoneDetection(phone);
  if (lower.includes(".") || lower.includes("/")) return linkDetection("link", raw);
  return unknownDetection(raw);
}
