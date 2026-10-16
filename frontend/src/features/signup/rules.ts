/**
 * Client-side mirror of the backend's sign-up rules (backend/app/services/signup.py,
 * passwords.py, nicknames.py). The server stays the judge: these only drive the live hints
 * (red until met, strength bar, nickname format). Pure functions, no React.
 */
import { detect } from "@/lib/scan";

/** The only country the sign-up accepts (backend: Tunisian numbers only). */
export const COUNTRY_PREFIX = "+216";

/** Digits of the SMS code (backend: 6-digit OTP). */
export const CODE_LENGTH = 6;

/** Tunisian mobile / landline, 8 digits (backend: Tunisian numbers only). */
export function isValidPhone(digits: string): boolean {
  return /^[2-9]\d{7}$/.test(digits);
}

/** Keep digits, drop a pasted +216 / 00216 prefix, max 8. */
export function cleanPhone(raw: string): string {
  let digits = raw.replace(/\D/g, "");
  if (digits.length > 8 && digits.startsWith("00216")) digits = digits.slice(5);
  else if (digits.length > 8 && digits.startsWith("216")) digits = digits.slice(3);
  return digits.slice(0, 8);
}

/** `22123456` -> `22 123 456` (as typed: partial numbers too). */
export function formatPhone(digits: string): string {
  if (digits.length <= 2) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 2)} ${digits.slice(2)}`;
  return `${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
}

export function toE164(digits: string): string {
  return `${COUNTRY_PREFIX}${digits}`;
}

/** `+216 22 123 456`: the user's own number, in their own flow (step strip, "Envoyé au"). */
export function formatFullPhone(digits: string): string {
  return `${COUNTRY_PREFIX} ${formatPhone(digits)}`;
}

/** `+216 •• ••• 456`: what the monitor and the log may print. */
export function maskPhone(digits: string): string {
  return `+216 •• ••• ${digits.slice(5) || "•••"}`;
}

// ---------- nickname ----------

export const NICKNAME_PATTERN = /^[a-z0-9._]{3,20}$/;
/** Refused as a prefix too (backend setting `nickname_reserved`). */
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

/** Lowercase, no leading @. */
export function cleanNickname(raw: string): string {
  return raw.trim().toLowerCase().replace(/^@+/, "");
}

/** Local format check: an error code, or null when the server should be asked. */
export function nicknameLocalError(nickname: string): string | null {
  if (!NICKNAME_PATTERN.test(nickname)) return "nickname_invalid";
  if (RESERVED_NICKNAMES.some((word) => nickname.startsWith(word))) return "nickname_reserved";
  if (/\d{6,}/.test(nickname)) return "nickname_not_allowed";
  return null;
}

/** A free-looking alternative for a taken nickname. */
export function suggestNickname(nickname: string): string {
  const base = nickname.length <= 17 ? nickname : nickname.slice(0, 17);
  return `${base}.tn`;
}

// ---------- e-mail ----------

export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i.test(value.trim());
}

// ---------- password ----------

export const PASSWORD_MIN = 8;
/** The most common ones (the backend holds the full list and has the last word). */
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
  /** 0-100, drives the bar width. */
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

// ---------- store link ----------

export interface StoreLink {
  platform: string;
  handle: string;
}

/** The store link detection of the scanner (Facebook, Instagram, TikTok, Tayara). */
export function detectStoreLink(url: string): StoreLink | null {
  const found = detect(url, "buyer");
  if (!found || found.kind !== "link" || !found.platform) return null;
  // The handle is the first path segment (instagram.com/chic.store.demo, tiktok.com/@x).
  const path = url
    .trim()
    .replace(/^[a-z]+:\/\//i, "")
    .split(/[?#]/)[0]
    .split("/")
    .slice(1);
  const handle = (path.find((part) => part.length > 0) ?? "").replace(/^@/, "");
  return { platform: found.platform, handle };
}

// ---------- store name (a store born here) ----------

/** The drawing: "Trois lettres au moins." (the server refuses under 2 and over 60). */
export const STORE_NAME_MIN = 3;
/** The drawing's `maxlength` of the name field. */
export const STORE_NAME_MAX = 40;

export type StoreNameStatus = "empty" | "short" | "ok";

/**
 * The live hint under the name field: nothing typed yet, under three letters, or fine so far
 * (the server checks at sending whether it looks like a verified store's: no live check exists).
 */
export function storeNameStatus(name: string): StoreNameStatus {
  const length = Array.from(name.trim()).length;
  if (length === 0) return "empty";
  return length < STORE_NAME_MIN ? "short" : "ok";
}

// ---------- store screenshot (a store with a page) ----------

/** What the import accepts (the drawing: PNG or JPG; WebP too). */
export const SHOT_MIMES = ["image/png", "image/jpeg", "image/webp"] as const;
export const SHOT_ACCEPT = SHOT_MIMES.join(",");

/** The file picker already filters; a dropped or renamed file may not match. */
export function isShotMime(mime: string): boolean {
  return (SHOT_MIMES as readonly string[]).includes(mime.toLowerCase());
}

export interface FileSizeWords {
  /** The number, in the page's decimal mark and Latin digits. */
  value: string;
  unit: "kb" | "mb";
}

/**
 * A file size in plain words (drawing: "340 Ko", "1,2 Mo"): whole kilobytes (at least 1) under
 * one megabyte, else megabytes with one decimal. The unit's word comes from the messages.
 */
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
