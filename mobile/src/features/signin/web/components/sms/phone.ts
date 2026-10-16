// SYNCED FROM frontend/src/features/signin/components/sms/phone.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * The number field of the "Code SMS" tab and of "Mot de passe oublié" (docs/design/
 * signin-desktop.dc.html): Tunisian numbers only, typed after a fixed `+216` box as
 * `22 123 456`. Pure functions, no React. Same writing as the sign-up page's number step.
 */

/** The only country of the SMS sign-in and the password reset (backend: Tunisian only). */
export const COUNTRY_PREFIX = "+216";

/** Digits of the SMS code (backend: 6-digit OTP). */
export const CODE_LENGTH = 6;

/** Tunisian mobile / landline, 8 digits (drawing `smsOk`). */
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

/** `22123456` -> `22 123 456` (partial numbers too, drawing `fmtPhone`). */
export function formatPhone(digits: string): string {
  if (digits.length <= 2) return digits;
  if (digits.length <= 5) return `${digits.slice(0, 2)} ${digits.slice(2)}`;
  return `${digits.slice(0, 2)} ${digits.slice(2, 5)} ${digits.slice(5)}`;
}

/** `+21622123456`: what the API receives. */
export function toE164(digits: string): string {
  return `${COUNTRY_PREFIX}${digits}`;
}

/** `+216 22 123 456`: the visitor's own number, in their own flow ("Code envoyé au"). */
export function formatFullPhone(digits: string): string {
  return `${COUNTRY_PREFIX} ${formatPhone(digits)}`;
}

/**
 * The digits after an edit of the formatted field. Deleting one of the spaces leaves the same
 * digits (the field would look stuck), so it removes the digit before the caret instead.
 */
export function editedPhone(previous: string, raw: string, caret: number | null): string {
  const digits = cleanPhone(raw);
  if (digits !== previous || raw.length >= formatPhone(previous).length) return digits;
  const before = raw.slice(0, caret ?? raw.length).replace(/\D/g, "").length;
  if (before === 0) return digits;
  return previous.slice(0, before - 1) + previous.slice(before);
}

/** Only the digits of a typed / pasted / autofilled code, at most six. */
export function cleanCode(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, CODE_LENGTH);
}
