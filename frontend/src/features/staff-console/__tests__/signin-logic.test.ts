import { describe, expect, it } from "vitest";

import {
  canSubmitCredentials,
  challengeOf,
  digitsOnly,
  formatClock,
  INITIAL_SIGN_IN,
  isEmailLike,
  secondsLeft,
  signInErrorKey,
  signInReducer,
  type SignInState,
} from "../signin-logic";

const NOW = 1_700_000_000_000;

describe("signInErrorKey", () => {
  it("keeps the contract's codes and folds the rest into unknown", () => {
    expect(signInErrorKey("invalid_credentials")).toBe("invalid_credentials");
    expect(signInErrorKey("account_inactive")).toBe("account_inactive");
    expect(signInErrorKey("staff_token_invalid")).toBe("staff_token_invalid");
    expect(signInErrorKey("code_invalid")).toBe("code_invalid");
    expect(signInErrorKey("rate_limited")).toBe("rate_limited");
    expect(signInErrorKey("something_else")).toBe("unknown");
  });
});

describe("challengeOf", () => {
  it("reads the token, the masked e-mail and the expiry", () => {
    const c = challengeOf({ staff_token: "tok", expires_in: 600, sent_to: "sa•••@t.tn" }, NOW);
    expect(c).toEqual({ token: "tok", sentTo: "sa•••@t.tn", until: NOW + 600_000, at: NOW });
  });
  it("needs a token and defaults the expiry", () => {
    expect(challengeOf({}, NOW)).toBeNull();
    expect(challengeOf({ staff_token: "" }, NOW)).toBeNull();
    expect(challengeOf({ staff_token: "tok" }, NOW)?.until).toBe(NOW + 600_000);
  });
});

describe("the sign-in steps", () => {
  it("starts on the credentials, busy on submit", () => {
    const s = signInReducer(INITIAL_SIGN_IN, { type: "submit" });
    expect(s).toMatchObject({ step: "credentials", busy: true, error: null });
  });
  it("moves to the code step when the account's e-mail code is on", () => {
    const busy = signInReducer(INITIAL_SIGN_IN, { type: "submit" });
    const s = signInReducer(busy, {
      type: "failed",
      code: "staff_code_required",
      details: { staff_token: "tok", expires_in: 300, sent_to: "sa•••@t.tn" },
      now: NOW,
    });
    expect(s.step).toBe("code");
    expect(s.busy).toBe(false);
    expect(s.error).toBeNull();
    expect(s.challenge?.token).toBe("tok");
    expect(s.challenge?.until).toBe(NOW + 300_000);
  });
  it("says unknown when the code step comes without a token", () => {
    const s = signInReducer(INITIAL_SIGN_IN, { type: "failed", code: "staff_code_required" });
    expect(s).toMatchObject({ step: "credentials", error: "unknown" });
  });
  it("shows the wrong e-mail or password and nothing more", () => {
    const s = signInReducer(INITIAL_SIGN_IN, { type: "failed", code: "invalid_credentials" });
    expect(s).toMatchObject({ step: "credentials", busy: false, error: "invalid_credentials" });
  });
  it("keeps the attempts left on a wrong code", () => {
    const code: SignInState = {
      ...INITIAL_SIGN_IN,
      step: "code",
      busy: true,
      challenge: { token: "tok", sentTo: "", until: NOW + 1000, at: NOW },
    };
    const s = signInReducer(code, { type: "failed", code: "code_invalid", details: { attempts_left: 3 } });
    expect(s).toMatchObject({ step: "code", busy: false, error: "code_invalid", attemptsLeft: 3 });
  });
  it("goes back to the password when the code token died", () => {
    const code: SignInState = {
      ...INITIAL_SIGN_IN,
      step: "code",
      challenge: { token: "tok", sentTo: "", until: NOW + 1000, at: NOW },
    };
    const s = signInReducer(code, { type: "failed", code: "staff_token_invalid" });
    expect(s).toMatchObject({ step: "credentials", challenge: null, error: "staff_token_invalid" });
  });
  it("locks the form for the retry-after of a rate limit", () => {
    const s = signInReducer(INITIAL_SIGN_IN, {
      type: "failed",
      code: "rate_limited",
      retryAfterSeconds: 90,
      now: NOW,
    });
    expect(s.error).toBe("rate_limited");
    expect(s.lockedUntil).toBe(NOW + 90_000);
    expect(secondsLeft(s.lockedUntil, NOW + 30_000)).toBe(60);
    expect(canSubmitCredentials("a@b.tn", "longenough", s, NOW + 30_000)).toBe(false);
    expect(canSubmitCredentials("a@b.tn", "longenough", s, NOW + 91_000)).toBe(true);
  });
  it("back and edit clear the error, back also drops the challenge", () => {
    const code: SignInState = {
      ...INITIAL_SIGN_IN,
      step: "code",
      error: "code_invalid",
      challenge: { token: "tok", sentTo: "", until: NOW + 1000, at: NOW },
      lockedUntil: NOW + 5000,
    };
    const back = signInReducer(code, { type: "back" });
    expect(back).toMatchObject({ step: "credentials", challenge: null, error: null, lockedUntil: NOW + 5000 });
    const edited = signInReducer({ ...INITIAL_SIGN_IN, error: "invalid_credentials" }, { type: "edit" });
    expect(edited.error).toBeNull();
    expect(signInReducer(INITIAL_SIGN_IN, { type: "edit" })).toBe(INITIAL_SIGN_IN);
  });
});

describe("the form", () => {
  it("needs an e-mail and eight characters", () => {
    expect(isEmailLike("sana.team@demo.trustlink.test")).toBe(true);
    expect(isEmailLike("20123456")).toBe(false);
    expect(canSubmitCredentials("a@b.tn", "short", INITIAL_SIGN_IN)).toBe(false);
    expect(canSubmitCredentials("a@b.tn", "longenough", INITIAL_SIGN_IN)).toBe(true);
    expect(canSubmitCredentials("a@b.tn", "longenough", { busy: true, lockedUntil: null })).toBe(false);
  });
  it("keeps six digits and writes a clock", () => {
    expect(digitsOnly("12 34-567")).toBe("123456");
    expect(formatClock(65)).toBe("1:05");
    expect(formatClock(600)).toBe("10:00");
  });
});
