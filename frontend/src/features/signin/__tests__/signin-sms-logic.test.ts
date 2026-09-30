/**
 * Pure helpers of part B: the number field (formatting, pasted prefixes, deleting a space) and
 * the live rules of the new password (mirrored from backend/app/services/passwords.py).
 */
import { describe, expect, it } from "vitest";

import { checkNewPassword, PASSWORD_MIN } from "../components/forgot/password";
import { signinErrorKey } from "../components/sms/errors";
import {
  cleanCode,
  cleanPhone,
  editedPhone,
  formatFullPhone,
  formatPhone,
  isValidPhone,
  toE164,
} from "../components/sms/phone";

describe("phone helpers", () => {
  it("formats as typed", () => {
    expect(formatPhone("2")).toBe("2");
    expect(formatPhone("2251")).toBe("22 51");
    expect(formatPhone("22510101")).toBe("22 510 101");
    expect(formatFullPhone("22510101")).toBe("+216 22 510 101");
    expect(toE164("22510101")).toBe("+21622510101");
  });

  it("drops a pasted country prefix and keeps 8 digits", () => {
    expect(cleanPhone("+216 22 510 101")).toBe("22510101");
    expect(cleanPhone("00216 22 510 101")).toBe("22510101");
    expect(cleanPhone("22 510 101 999")).toBe("22510101");
  });

  it("accepts Tunisian numbers only", () => {
    expect(isValidPhone("22510101")).toBe(true);
    expect(isValidPhone("02510101")).toBe(false);
    expect(isValidPhone("2251010")).toBe(false);
  });

  it("removes the digit before a deleted space", () => {
    // "22 510 101" with the space after "22" deleted, caret after "22".
    expect(editedPhone("22510101", "22510 101", 2)).toBe("2510101");
  });

  it("keeps only the digits of a code, six at most", () => {
    expect(cleanCode("TrustLinkTN: 482 913")).toBe("482913");
    expect(cleanCode("1234567")).toBe("123456");
  });
});

describe("new password rules", () => {
  it("needs the minimum length", () => {
    expect(PASSWORD_MIN).toBe(8);
    const check = checkNewPassword("Ab#1", "22510101");
    expect(check.rules.find((r) => r.id === "length")?.ok).toBe(false);
    expect(check.allOk).toBe(false);
    expect(check.score).toBeLessThanOrEqual(28);
  });

  it("refuses common passwords and repeated characters", () => {
    expect(checkNewPassword("azerty123", "").rules[1].ok).toBe(false);
    expect(checkNewPassword("Mot-De-Passe", "").rules[1].ok).toBe(false);
    expect(checkNewPassword("aaaaaaaaaa", "").rules[1].ok).toBe(false);
  });

  it("refuses the phone digits", () => {
    expect(checkNewPassword("moi22510101", "22510101").rules[2].ok).toBe(false);
    expect(checkNewPassword("x-510101-y", "22510101").rules[2].ok).toBe(false);
    expect(checkNewPassword("jasmin-mer", "22510101").rules[2].ok).toBe(true);
  });

  it("scores a strong password high once every rule passes", () => {
    const check = checkNewPassword("Jasmin-Mer#47", "22510101");
    expect(check.allOk).toBe(true);
    expect(check.score).toBeGreaterThan(80);
  });

  it("an empty password passes nothing", () => {
    const check = checkNewPassword("", "22510101");
    expect(check.rules.every((r) => !r.ok)).toBe(true);
    expect(check.score).toBe(0);
  });
});

describe("error keys", () => {
  it("maps known codes and falls back to unknown", () => {
    expect(signinErrorKey("otp_locked")).toBe("otp_locked");
    expect(signinErrorKey("brand_new_code")).toBe("unknown");
  });
});
