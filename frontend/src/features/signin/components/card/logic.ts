/**
 * Pure rules of the sign-in card (docs/design/signin-desktop.dc.html): what the identifier
 * field holds (drawing `kind()` / `identOk`), what the API receives, where the page goes back
 * to, and the method remembered on this device. No React.
 */
import { safeNextPath } from "@/lib/auth/guard";
import { ROUTES } from "@/lib/routes";
import { parseTunisianPhone, TUNISIA_COUNTRY_CODE } from "@/lib/scan";

/** The fixed box drawn before a phone number in the identifier field. */
export const COUNTRY_PREFIX = `+${TUNISIA_COUNTRY_CODE}`;

/** Drawing `pwOk`: the backend's `password_min_length` default (no account has a shorter one). */
export const MIN_PASSWORD_LENGTH = 8;

/** The two tabs of the card, in the drawing's order. */
export const SIGNIN_METHODS = ["password", "sms"] as const;
export type SigninMethod = (typeof SIGNIN_METHODS)[number];

/** How the visitor got in (the success view's "connecté par …"). */
export type SigninVia = "password" | "sms" | "reset";

/** The method a sign-in counts as for "Dernière méthode utilisée" (a reset is a password). */
export function methodOf(via: SigninVia): SigninMethod {
  return via === "sms" ? "sms" : "password";
}

/** localStorage key of the last method used on this device (drawing `tl-signin-method`). */
export const LAST_METHOD_KEY = "tl-signin-method";

export function isSigninMethod(value: unknown): value is SigninMethod {
  return value === "password" || value === "sms";
}

export type IdentifierKind = "none" | "phone" | "email";

/** Drawing `kind()`: an "@" makes an e-mail, digits / spaces / "+" a phone number. */
export function identifierKind(value: string): IdentifierKind {
  const text = value.trim();
  if (text === "") return "none";
  if (text.includes("@")) return "email";
  if (/^[\d\s+]+$/.test(text)) return "phone";
  return "none";
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

/** Drawing `identOk`: a phone with 8 digits or more, or an e-mail that looks complete. */
export function isIdentifierReady(value: string): boolean {
  const kind = identifierKind(value);
  if (kind === "phone") return value.replace(/\D/g, "").length >= 8;
  if (kind === "email") return EMAIL.test(value.trim());
  return false;
}

/** What `POST /auth/login` receives: a Tunisian number as E.164, anything else trimmed. */
export function identifierForApi(value: string): string {
  if (identifierKind(value) === "phone") {
    const phone = parseTunisianPhone(value);
    if (phone) return phone.e164;
  }
  return value.trim();
}

/**
 * The `?next=` path to go back to (after sign-in, and for "Retour"): a path of this app only,
 * never the sign-in or sign-up page itself (that would loop). `null` = the home page.
 */
export function nextPath(value: string | null | undefined): string | null {
  const safe = safeNextPath(value);
  if (safe === ROUTES.landing) return null;
  const path = safe.split(/[?#]/)[0].replace(/\/+$/, "");
  if (path === ROUTES.signIn || path === ROUTES.signUp) return null;
  return safe;
}
