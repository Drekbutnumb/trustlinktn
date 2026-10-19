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

export type NewPasswordRuleId = "length" | "common" | "personal";

export interface NewPasswordRule {
  id: NewPasswordRuleId;
  ok: boolean;
}

export interface NewPasswordCheck {
  rules: NewPasswordRule[];
  allOk: boolean;
  score: number;
}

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
