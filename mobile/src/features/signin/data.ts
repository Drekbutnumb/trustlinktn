/**
 * Pure rules of the sign-in screen, as on the website (frontend/src/features/signin/components/
 * card/logic.ts and frontend/src/features/demo/logic.ts). Those two files import website-only
 * modules (`@/lib/auth/guard`, `@/lib/scan`) or belong to another feature, so the few rules the
 * phone needs are kept here, with the same names and behaviour. Everything else of the flow
 * (the number, the code, the password rules, the errors, the clocks) is the website's own code,
 * synced into `./web/` (shared.json). No React.
 */
import { ROUTES } from "@/lib/routes";

import { CODE_LENGTH, COUNTRY_PREFIX, formatPhone } from "./web/components/sms/phone";

/* ---------------------------------------------------------------- methods */

/** The two tabs of the card, in the drawing's order. */
export const SIGNIN_METHODS = ["password", "sms"] as const;
export type SigninMethod = (typeof SIGNIN_METHODS)[number];

/** How the visitor got in (the success view's "connecté par …"). */
export type SigninVia = "password" | "sms" | "reset";

/** The method a sign-in counts as for "Dernière méthode utilisée" (a reset is a password). */
export function methodOf(via: SigninVia): SigninMethod {
  return via === "sms" ? "sms" : "password";
}

/** The website's key of the last method used on this device (drawing `tl-signin-method`). */
export const LAST_METHOD_KEY = "tl-signin-method";

export function isSigninMethod(value: unknown): value is SigninMethod {
  return value === "password" || value === "sms";
}

/** Drawing `pwOk`: the backend's `password_min_length` default (no account has a shorter one). */
export const MIN_PASSWORD_LENGTH = 8;

/** Drawing `.tl-bar`: the time the welcome stays before going back. */
export const REDIRECT_MS = 2400;

/* ---------------------------------------------------------------- identifier */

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

const TUNISIA_COUNTRY_CODE = COUNTRY_PREFIX.slice(1);
const NATIONAL_LENGTH = 8;

/**
 * The website's `parseTunisianPhone` (lib/scan/detect.ts): the eight national digits of a
 * Tunisian number typed in any usual way (`22 123 456`, `+216…`, `00216…`), else `null`.
 */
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

/** What `POST /auth/login` receives: a Tunisian number as E.164, anything else trimmed. */
export function identifierForApi(value: string): string {
  if (identifierKind(value) === "phone") {
    const national = tunisianNational(value);
    if (national) return `${COUNTRY_PREFIX}${national}`;
  }
  return value.trim();
}

/* ---------------------------------------------------------------- the number field */

/**
 * Where the caret was after an edit of the formatted number (`22 123 456`): the first place the
 * new text differs from the old one. A phone keyboard does not tell the caret with the change;
 * the website's `editedPhone()` needs it only when a space was deleted (it then removes the
 * digit before it), and that place is exactly where the two texts part.
 */
export function caretAfterEdit(previousDigits: string, raw: string): number | null {
  const before = formatPhone(previousDigits);
  if (raw.length >= before.length) return null;
  let i = 0;
  while (i < raw.length && raw[i] === before[i]) i += 1;
  return i;
}

/* ---------------------------------------------------------------- where to go after */

/** `/claims?tab=open` -> a path of this app; anything else -> "/" (the website's guard rule). */
export function safeNextPath(value: string | null | undefined): string {
  if (!value) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  if (/[\u0000-\u001f]/.test(value)) return "/";
  return value;
}

/**
 * The `next` path to go back to (after sign-in, and for "Retour"): a path of this app only,
 * never the sign-in or sign-up page itself (that would loop). `null` = no such path.
 */
export function nextPath(value: string | string[] | null | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  const safe = safeNextPath(raw);
  if (safe === ROUTES.landing) return null;
  const path = safe.split(/[?#]/)[0].replace(/\/+$/, "");
  if (path === ROUTES.signIn || path === ROUTES.signUp) return null;
  return safe;
}

/** The app's home (the website's landing is the Accueil tab on the phone). */
export const HOME_HREF = "/(tabs)/home";

export type LeaveTarget = { kind: "replace"; href: string } | { kind: "back" };

/**
 * After sign-in (or "Retour"): the `next` path when one was given, else the screen the visitor
 * came from, else Accueil.
 */
export function leaveTarget(next: string | null, canGoBack: boolean): LeaveTarget {
  if (next) return { kind: "replace", href: next };
  if (canGoBack) return { kind: "back" };
  return { kind: "replace", href: HOME_HREF };
}

/* ---------------------------------------------------------------- demo help (dev only) */

/** The website's demo box rules (frontend/src/features/demo/data.ts). */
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

// No lookbehind (older Hermes engines): "not after a digit" is a non-digit or the start.
const CODE_IN_TEXT = new RegExp(`(?:^|\\D)(\\d{${CODE_LENGTH}})(?!\\d)`);
const digitsOf = (value: string): string => value.replace(/\D/g, "");

/** The newest SMS carrying a six-digit code sent to `phone` (E.164), or `null`. */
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

/** The SMS text around its code, so the code can be drawn bold. */
export function splitAtCode(sms: LastSms): [before: string, after: string] {
  const at = sms.text.indexOf(sms.code);
  if (at === -1) return [`${sms.text} `, ""];
  return [sms.text.slice(0, at), sms.text.slice(at + sms.code.length)];
}

/** The chip's name from the persona's label: the part before its parenthesis. */
export function personaName(label: string): string {
  const at = label.indexOf(" (");
  return (at > 0 ? label.slice(0, at) : label).trim() || label;
}

/** Login-as failures the demo words cover (`demo.errors.<code>`), else `unknown`. */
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
