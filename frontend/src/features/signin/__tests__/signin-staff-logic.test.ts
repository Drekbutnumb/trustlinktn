import { describe, expect, it } from "vitest";

import { signinErrorKey } from "../components/sms/errors";

describe("the staff refusals", () => {
  it("words them", () => {
    expect(signinErrorKey("staff_reset_blocked")).toBe("staff_reset_blocked");
    expect(signinErrorKey("staff_use_console")).toBe("staff_use_console");
  });
});
