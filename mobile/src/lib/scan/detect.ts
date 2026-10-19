export type ScanMode = "buyer" | "store";

export type DetectedKind = "link" | "phone" | "unknown";

interface PlatformRule {
  platform: string;
  test: (lower: string) => boolean;
}

export const PLATFORM_RULES = [
  { platform: "instagram", test: (t) => t.includes("instagram") || t.includes("instagr.am") },
  { platform: "tiktokShare", test: (t) => /\bv[mt]\.tiktok\.com\b/.test(t) },
  { platform: "tiktok", test: (t) => t.includes("tiktok") },
  { platform: "facebookShare", test: (t) => /\bfb\.(?:me|com|watch)\b/.test(t) },
  { platform: "facebook", test: (t) => t.includes("facebook") },
  { platform: "tayara", test: (t) => t.includes("tayara") },
] as const satisfies readonly PlatformRule[];

export type LinkPlatform = (typeof PLATFORM_RULES)[number]["platform"] | "link";

export type DetectedPlatform = LinkPlatform | "phone";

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
  platform: DetectedPlatform | null;
  value: string;
  display: string;
}

export const TUNISIA_COUNTRY_CODE = "216";
export const NATIONAL_LENGTH = 8;

const PHONE_CHARS = /^[\d\s+().-]+$/;

const WHATSAPP_LINK = /(?:wa\.me\/|whatsapp\.com\/send\?(?:[^#]*&)?phone=)\+?(\d{8,15})/;

export interface TunisianPhone {
  national: string;
  e164: string;
  display: string;
}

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

function displayNational(national: string): string {
  const groups = [national.slice(0, 2), national.slice(2, 5), national.slice(5, 8)].filter(Boolean);
  return [`+${TUNISIA_COUNTRY_CODE}`, ...groups].join(" ");
}

export function parseTunisianPhone(raw: string): TunisianPhone | null {
  const national = nationalDigits(raw);
  if (national === null || national.length !== NATIONAL_LENGTH) return null;
  return {
    national,
    e164: `+${TUNISIA_COUNTRY_CODE}${national}`,
    display: displayNational(national),
  };
}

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
