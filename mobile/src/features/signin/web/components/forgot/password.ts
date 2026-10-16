// SYNCED FROM frontend/src/features/signin/components/forgot/password.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Live rules of the new password (drawing "Un nouveau mot de passe"): the sign-up page's
 * rules, mirrored from the backend (backend/app/services/passwords.py). They only drive the
 * hints (red cross until met, strength bar); the server stays the judge and also checks the
 * nickname, which this screen does not know. Pure functions, no React.
 */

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

export type NewPasswordRuleId = "length" | "common" | "personal";

export interface NewPasswordRule {
  id: NewPasswordRuleId;
  ok: boolean;
}

export interface NewPasswordCheck {
  rules: NewPasswordRule[];
  allOk: boolean;
  /** 0-100, the width of the strength bar (drawing npwScore). */
  score: number;
}

/** `phone`: the national digits of the account's number (typed in step 1). */
export function checkNewPassword(password: string, phone: string): NewPasswordCheck {
  const lower = password.toLowerCase();
  const squash = lower.replace(/[^a-z0-9]/g, "");
  const length = password.length >= PASSWORD_MIN;
  const common =
    password.length > 0 &&
    !COMMON_PASSWORDS.has(lower) &&
    !COMMON_PASSWORDS.has(squash) &&
    new Set(lower).size > 2;
  const personal = password.length > 0 && !(phone.length >= 6 && squash.includes(phone.slice(-6)));
  const allOk = length && common && personal;

  let score =
    (Math.min(password.length, 14) / 14) * 60 +
    (/\d/.test(password) ? 15 : 0) +
    (/[^A-Za-z0-9]/.test(password) ? 15 : 0) +
    (/[A-Z]/.test(password) ? 10 : 0);
  if (!allOk) score = Math.min(score, 28);

  return {
    rules: [
      { id: "length", ok: length },
      { id: "common", ok: common },
      { id: "personal", ok: personal },
    ],
    allOk,
    score: Math.round(score),
  };
}
