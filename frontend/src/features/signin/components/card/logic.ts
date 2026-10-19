import { safeNextPath } from "@/lib/auth/guard";
import { ROUTES } from "@/lib/routes";
import { parseTunisianPhone, TUNISIA_COUNTRY_CODE } from "@/lib/scan";

export const COUNTRY_PREFIX = `+${TUNISIA_COUNTRY_CODE}`;

export const MIN_PASSWORD_LENGTH = 8;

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

export function identifierForApi(value: string): string {
  if (identifierKind(value) === "phone") {
    const phone = parseTunisianPhone(value);
    if (phone) return phone.e164;
  }
  return value.trim();
}

export function nextPath(value: string | null | undefined): string | null {
  const safe = safeNextPath(value);
  if (safe === ROUTES.landing) return null;
  const path = safe.split(/[?#]/)[0].replace(/\/+$/, "");
  if (path === ROUTES.signIn || path === ROUTES.signUp) return null;
  return safe;
}
