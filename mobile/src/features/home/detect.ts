export type DetectedKind = "link" | "phone" | "unknown";

export interface Detection {
  kind: DetectedKind;
  value: string;
  display: string;
}

const TUNISIA_COUNTRY_CODE = "216";
const NATIONAL_LENGTH = 8;
const PHONE_CHARS = /^[\d\s+().-]+$/;
const WHATSAPP_LINK = /(?:wa\.me\/|whatsapp\.com\/send\?(?:[^#]*&)?phone=)\+?(\d{8,15})/;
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

export function parseTunisianPhone(raw: string): { e164: string; display: string } | null {
  const national = nationalDigits(raw);
  if (national === null || national.length !== NATIONAL_LENGTH) return null;
  return {
    e164: `+${TUNISIA_COUNTRY_CODE}${national}`,
    display: `+${TUNISIA_COUNTRY_CODE} ${national.slice(0, 2)} ${national.slice(2, 5)} ${national.slice(5)}`,
  };
}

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

export type HubKind = "store" | "number" | "words";

export function hubKindOf(text: string): HubKind | null {
  const found = detect(text);
  if (!found) return null;
  return found.kind === "link" ? "store" : found.kind === "phone" ? "number" : "words";
}

export const DEMO_STORE_RESOLVED = "instagram.com/chic.store.demo";
export const DEMO_NUMBER_ANY = "+216 22 123 456";
