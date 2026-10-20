import { describe, expect, it } from "vitest";

import { staffChallengeOf, staffCodeState } from "../components/card/staff";
import { signinErrorKey } from "../components/sms/errors";

describe("the staff sign-in's second step", () => {
  it("starts only on staff_code_required with a token", () => {
    const now = 1_000_000;
    expect(
      staffChallengeOf("staff_code_required", { staff_token: "t1", expires_in: 120 }, now),
    ).toEqual({ token: "t1", wait: { until: now + 120_000, at: now } });
    expect(staffChallengeOf("staff_code_required", {}, now)).toBeNull();
    expect(staffChallengeOf("invalid_credentials", { staff_token: "t1" }, now)).toBeNull();
    expect(staffChallengeOf("staff_code_required", { staff_token: "t1" }, now)?.wait.until).toBe(
      now + 300_000,
    );
  });

  it("draws the code boxes from the last answer", () => {
    expect(staffCodeState(null, true)).toBe("checking");
    expect(staffCodeState("otp_locked", false)).toBe("locked");
    expect(staffCodeState("otp_invalid", false)).toBe("wrong");
    expect(staffCodeState(null, false)).toBe("idle");
  });

  it("words the staff refusals", () => {
    expect(signinErrorKey("staff_password_required")).toBe("staff_password_required");
    expect(signinErrorKey("staff_reset_blocked")).toBe("staff_reset_blocked");
    expect(signinErrorKey("staff_token_invalid")).toBe("staff_token_invalid");
  });
});
