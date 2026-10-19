export const COUNTRY_PREFIX = "+216";

export const CODE_LENGTH = 6;

export function isValidPhone(digits: string): boolean {
  return /^[2-9]\d{7}$/.test(digits);
}

export function cleanPhone(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.length > 8 && digits.startsWith("00216")) digits = digits.slice(5);
  else if (digits.length > 8 && digits.startsWith("216")) digits = digits.slice(3);
  return digits.slice(0, 8);
}

export function formatPhone(digits: string): string {
  if (digits.length <= 2) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 2)} ${digits.slice(2)}`;
  return `${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
}

export function toE164(digits: string): string {
  return `${COUNTRY_PREFIX}${digits}`;
}

export function formatFullPhone(digits: string): string {
  return `${COUNTRY_PREFIX} ${formatPhone(digits)}`;
}

export function maskPhone(digits: string): string {
  return `+216 •• ••• ${digits.slice(5) || "•••"}`;
}

export const NICKNAME_PATTERN = /^[a-z0-9._]{3,20}$/;
export const RESERVED_NICKNAMES = [
  "admin",
  "administrator",
  "moderator",
  "modo",
  "staff",
  "support",
  "help",
  "trustlink",
  "trustlinktn",
  "official",
  "officiel",
  "root",
  "system",
  "security",
] as const;

export function cleanNickname(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@+/, "");
}

export function nicknameLocalError(nickname: string): string | null {
  if (!NICKNAME_PATTERN.test(nickname)) return "nickname_invalid";
  if (RESERVED_NICKNAMES.some((word) => nickname.startsWith(word))) return "nickname_reserved";
  if (/\d{6,}/.test(nickname)) return "nickname_not_allowed";
  return null;
}

export function suggestNickname(nickname: string): string {
  const base = nickname.length <= 17 ? nickname : nickname.slice(0, 17);
  return `${base}.tn`;
}

export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(value.trim());
}

export const PASSWORD_MIN = 8;
const COMMON_PASSWORDS = new Set([
  "12345678",
  "123456789",
  "1234567890",
  "00000000",
  "11111111",
  "12341234",
  "87654321",
  "password",
  "password1",
  "motdepasse",
  "azerty123",
  "azertyuiop",
  "qwerty123",
  "qwertyuiop",
  "tunisie123",
  "tunisia123",
  "tunis123",
  "iloveyou",
  "sousse123",
  "sfax1234",
  "bonjour123",
  "abc12345",
  "admin123",
  "welcome1",
  "football",
  "123123123",
  "azerty12",
  "motdepasse1",
]);

export type PasswordRuleId = "length" | "common" | "personal";

export interface PasswordRule {
  id: PasswordRuleId;
  ok: boolean;
}

export type PasswordLevel = "empty" | "too_short" | "refused" | "medium" | "strong" | "very_strong";

export interface PasswordCheck {
  rules: PasswordRule[];
  allOk: boolean;
  score: number;
  level: PasswordLevel;
}

export function checkPassword(
  password: string,
  personal: { nickname: string; phone: string },
): PasswordCheck {
  const lower = password.toLowerCase();
  const squash = lower.replace(/[^a-z0-9]/g, "");
  const length = password.length >= PASSWORD_MIN;
  const common =
    password.length > 0 && !COMMON_PASSWORDS.has(lower) && !COMMON_PASSWORDS.has(squash);
  const nick = personal.nickname.replace(/[^a-z0-9]/g, "");
  const personalOk =
    password.length > 0 &&
    !(nick.length >= 3 && squash.includes(nick)) &&
    !(personal.phone.length >= 6 && squash.includes(personal.phone.slice(-6)));
  const rules: PasswordRule[] = [
    { id: "length", ok: length },
    { id: "common", ok: common },
    { id: "personal", ok: personalOk },
  ];
  const allOk = length && common && personalOk;

  let score = (Math.min(password.length, 14) / 14) * 55;
  if (/[a-z]/i.test(password) && /\d/.test(password)) score += 15;
  if (/[^A-Za-z0-9]/.test(password)) score += 15;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 15;
  if (!length) score = Math.min(score, 30);
  if (!common || !personalOk) score = Math.min(score, 24);
  score = Math.max(password ? 6 : 0, Math.min(100, Math.round(score)));

  const level: PasswordLevel = !password
    ? "empty"
    : !length
      ? "too_short"
      : !allOk
        ? "refused"
        : score < 50
          ? "medium"
          : score < 78
            ? "strong"
            : "very_strong";
  return { rules, allOk, score, level };
}

const PLATFORM_RULES: readonly { platform: string; test: (lower: string) => boolean }[] = [
  { platform: "instagram", test: (t) => t.includes("instagram") || t.includes("instagr.am") },
  { platform: "tiktokShare", test: (t) => /\bv[mt]\.tiktok\.com\b/.test(t) },
  { platform: "tiktok", test: (t) => t.includes("tiktok") },
  { platform: "facebookShare", test: (t) => /\bfb\.(?:me|com|watch)\b/.test(t) },
  { platform: "facebook", test: (t) => t.includes("facebook") },
  { platform: "tayara", test: (t) => t.includes("tayara") },
];

export const PLATFORM_CODES: readonly string[] = [
  ...PLATFORM_RULES.map((rule) => rule.platform),
  "link",
  "phone",
];

export function isDetectedPlatform(value: unknown): value is string {
  return typeof value === "string" && PLATFORM_CODES.includes(value);
}

const PHONE_CHARS = /^[\d\s+().-]+$/;
const WHATSAPP_LINK = /(?:wa\.me\/|whatsapp\.com\/send\?(?:[^#]*&)?phone=)\+?(\d{8,15})/;

function isTunisianNumber(raw: string): boolean {
  const text = raw.trim();
  if (!PHONE_CHARS.test(text)) return false;
  let digits = text.replace(/\D/g, "");
  const hasPlus = text.startsWith("+");
  if (digits.startsWith("00216")) digits = digits.slice(5);
  else if (digits.startsWith("0")) return false;
  else if (digits.startsWith("216") && (hasPlus || digits.length > 8)) digits = digits.slice(3);
  else if (hasPlus) return false;
  return digits.length === 8;
}

function detectLinkPlatform(text: string): string | null {
  const raw = text.trim();
  if (raw === "") return null;
  const lower = raw.toLowerCase();
  const rule = PLATFORM_RULES.find((r) => r.test(lower));
  if (rule) return rule.platform;
  const whatsapp = WHATSAPP_LINK.exec(lower);
  if (isTunisianNumber(raw) || (whatsapp && isTunisianNumber(whatsapp[1]))) return null;
  if (lower.includes(".") || lower.includes("/")) return "link";
  return null;
}

export interface StoreLink {
  platform: string;
  handle: string;
}

export function detectStoreLink(url: string): StoreLink | null {
  const platform = detectLinkPlatform(url);
  if (!platform) return null;
  const path = url
    .trim()
    .replace(/^[a-z]+:\/\//i, "")
    .split(/[?#]/)[0]
    .split("/")
    .slice(1);
  const handle = (path.find((part) => part.length > 0) ?? "").replace(/^@/, "");
  return { platform, handle };
}

export const STORE_NAME_MIN = 3;
export const STORE_NAME_MAX = 40;

export type StoreNameStatus = "empty" | "short" | "ok";

export function storeNameStatus(name: string): StoreNameStatus {
  const length = Array.from(name.trim()).length;
  if (length === 0) return "empty";
  return length < STORE_NAME_MIN ? "short" : "ok";
}

export const SHOT_MIMES = ["image/png", "image/jpeg", "image/webp"] as const;

export function isShotMime(mime: string): boolean {
  return (SHOT_MIMES as readonly string[]).includes(mime.toLowerCase());
}

export interface FileSizeWords {
  value: string;
  unit: "kb" | "mb";
}

export function formatFileSize(bytes: number, locale: string): FileSizeWords {
  const kilobytes = bytes / 1024;
  const tag = `${locale}-u-nu-latn`;
  if (kilobytes >= 1024) {
    const value = new Intl.NumberFormat(tag, {
      minimumFractionDigits: 1,
      maximumFractionDigits: 1,
    }).format(kilobytes / 1024);
    return { value, unit: "mb" };
  }
  const value = new Intl.NumberFormat(tag, { maximumFractionDigits: 0 }).format(
    Math.max(1, Math.round(kilobytes)),
  );
  return { value, unit: "kb" };
}
