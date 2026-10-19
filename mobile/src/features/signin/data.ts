import { ROUTES } from "@/lib/routes";

import { CODE_LENGTH, COUNTRY_PREFIX, formatPhone } from "./web/components/sms/phone";

export const SIGNIN_METHODS = ["password", "sms"] as const;
export type SigninMethod = (typeof SIGNIN_METHODS)[number];

export type SigninVia = "password" | "sms" | "reset";

export function methodOf(via: SigninVia): SigninMethod {
  return via === "sms" ? "sms" : "password";
}

export const LAST_METHOD_KEY = "tl-signin-method";

export function isSigninMethod(value: unknown): value is SigninMethod {
  return value === "password" || value === "sms";
}

export const MIN_PASSWORD_LENGTH = 8;

export const REDIRECT_MS = 2400;

export type IdentifierKind = "none" | "phone" | "email";

export function identifierKind(value: string): IdentifierKind {
  const text = value.trim();
  if (text === "") return "none";
  if (text.includes("@")) return "email";
  if (/^[\d\s+]+$/.test(text)) return "phone";
  return "none";
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

export function isIdentifierReady(value: string): boolean {
  const kind = identifierKind(value);
  if (kind === "phone") return value.replace(/\D/g, "").length >= 8;
  if (kind === "email") return EMAIL.test(value.trim());
  return false;
}

const TUNISIA_COUNTRY_CODE = COUNTRY_PREFIX.slice(1);
const NATIONAL_LENGTH = 8;

export function tunisianNational(raw: string): string | null {
  const text = raw.trim();
  if (!/^[\d\s+().-]+$/.test(text)) return null;
  const digits = text.replace(/\D/g, "");
  const hasPlus = text.startsWith("+");
  let national: string;
  if (digits.startsWith(`00${TUNISIA_COUNTRY_CODE}`)) national = digits.slice(5);
  else if (digits.startsWith("0")) return null;
  else if (
    digits.startsWith(TUNISIA_COUNTRY_CODE) &&
    (hasPlus || digits.length > NATIONAL_LENGTH)
  ) {
    national = digits.slice(TUNISIA_COUNTRY_CODE.length);
  } else if (hasPlus) return null;
  else national = digits;
  return national.length === NATIONAL_LENGTH ? national : null;
}

export function identifierForApi(value: string): string {
  if (identifierKind(value) === "phone") {
    const national = tunisianNational(value);
    if (national) return `${COUNTRY_PREFIX}${national}`;
  }
  return value.trim();
}

export function caretAfterEdit(previousDigits: string, raw: string): number | null {
  const before = formatPhone(previousDigits);
  if (raw.length >= before.length) return null;
  let i = 0;
  while (i < raw.length && raw[i] === before[i]) i += 1;
  return i;
}

export function safeNextPath(value: string | null | undefined): string {
  if (!value) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f]/.test(value)) return "/";
  return value;
}

export function nextPath(value: string | string[] | null | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const safe = safeNextPath(raw);
  if (safe === ROUTES.landing) return null;
  const path = safe.split(/[?#]/)[0].replace(/\/+$/, "");
  if (path === ROUTES.signIn || path === ROUTES.signUp) return null;
  return safe;
}

export const HOME_HREF = "/(tabs)/home";

export type LeaveTarget = { kind: "replace"; href: string } | { kind: "back" };

export function leaveTarget(next: string | null, canGoBack: boolean): LeaveTarget {
  if (next) return { kind: "replace", href: next };
  if (canGoBack) return { kind: "back" };
  return { kind: "replace", href: HOME_HREF };
}

export const INBOX_POLL_MS = 2000;
export const INBOX_LIMIT = 50;

export interface DevMessageLike {
  at: string;
  channel: string;
  to: string;
  text: string;
}

export interface LastSms {
  code: string;
  text: string;
  at: string;
}

const CODE_IN_TEXT = new RegExp(`(?:^|\\D)(\\d{${CODE_LENGTH}})(?!\\d)`);
const digitsOf = (value: string): string => value.replace(/\D/g, "");

export function latestSms(messages: readonly DevMessageLike[], phone: string): LastSms | null {
  const wanted = digitsOf(phone);
  if (wanted === "") return null;
  for (const message of messages) {
    if (message.channel !== "sms" || digitsOf(message.to) !== wanted) continue;
    const match = CODE_IN_TEXT.exec(message.text);
    if (match) return { code: match[1]!, text: message.text, at: message.at };
  }
  return null;
}

export function splitAtCode(sms: LastSms): [before: string, after: string] {
  const at = sms.text.indexOf(sms.code);
  if (at === -1) return [`${sms.text} `, ""];
  return [sms.text.slice(0, at), sms.text.slice(at + sms.code.length)];
}

export function personaName(label: string): string {
  const at = label.indexOf(" (");
  return (at > 0 ? label.slice(0, at) : label).trim() || label;
}

export const LOGIN_ERROR_CODES = [
  "persona_not_found",
  "no_account",
  "account_inactive",
  "rate_limited",
  "network_error",
] as const;

export function loginErrorKey(code: string): (typeof LOGIN_ERROR_CODES)[number] | "unknown" {
  return (LOGIN_ERROR_CODES as readonly string[]).includes(code)
    ? (code as (typeof LOGIN_ERROR_CODES)[number])
    : "unknown";
}
