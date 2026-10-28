import { describe, expect, it } from "vitest";

import {
  accessErrorKey,
  canChangePassword,
  codeFlowReducer,
  flowBusy,
  IDLE_FLOW,
  needsSetupPrompt,
  passwordMismatch,
  type CodeFlow,
} from "../access-logic";

const NOW = 1_700_000_000_000;
const SENT: CodeFlow = {
  stage: "sent",
  challenge: { sentTo: "sa•••@t.tn", until: NOW + 600_000, at: NOW },
  busy: false,
  error: null,
  attemptsLeft: null,
};

describe("turning the e-mail code on", () => {
  it("sends, then waits for the six digits", () => {
    const sending = codeFlowReducer(IDLE_FLOW, { type: "start" });
    expect(sending).toEqual({ stage: "sending" });
    expect(flowBusy(sending)).toBe(true);
    const sent = codeFlowReducer(sending, { type: "sent", sentTo: "sa•••@t.tn", expiresIn: 600, now: NOW });
    expect(sent).toEqual(SENT);
  });
  it("is busy while confirming, then done", () => {
    const confirming = codeFlowReducer(SENT, { type: "confirm" });
    expect(confirming).toMatchObject({ stage: "sent", busy: true, error: null });
    expect(codeFlowReducer(confirming, { type: "done" })).toEqual(IDLE_FLOW);
  });
  it("keeps the attempts left on a wrong code, gives up on a dead token", () => {
    const wrong = codeFlowReducer(SENT, { type: "failed", code: "code_invalid", details: { attempts_left: 2 } });
    expect(wrong).toMatchObject({ stage: "sent", busy: false, error: "code_invalid", attemptsLeft: 2 });
    expect(codeFlowReducer(SENT, { type: "failed", code: "staff_token_invalid" })).toEqual(IDLE_FLOW);
    expect(codeFlowReducer(SENT, { type: "failed", code: "otp_locked" })).toEqual(IDLE_FLOW);
  });
  it("goes back to idle when the sending fails or the member cancels", () => {
    expect(codeFlowReducer({ stage: "sending" }, { type: "failed", code: "rate_limited" })).toEqual(IDLE_FLOW);
    expect(codeFlowReducer(SENT, { type: "cancel" })).toEqual(IDLE_FLOW);
  });
});

describe("turning the e-mail code off", () => {
  it("asks the password, checks it, then is done", () => {
    const ask = codeFlowReducer(IDLE_FLOW, { type: "turnOff" });
    expect(ask).toEqual({ stage: "askPassword", busy: false, error: null });
    const busy = codeFlowReducer(ask, { type: "submitPassword" });
    expect(busy).toMatchObject({ stage: "askPassword", busy: true });
    const wrong = codeFlowReducer(busy, { type: "failed", code: "wrong_password" });
    expect(wrong).toEqual({ stage: "askPassword", busy: false, error: "wrong_password" });
    expect(codeFlowReducer(wrong, { type: "done" })).toEqual(IDLE_FLOW);
  });
  it("ignores events that do not fit the stage", () => {
    expect(codeFlowReducer(IDLE_FLOW, { type: "confirm" })).toBe(IDLE_FLOW);
    expect(codeFlowReducer(IDLE_FLOW, { type: "submitPassword" })).toBe(IDLE_FLOW);
    expect(codeFlowReducer(IDLE_FLOW, { type: "failed", code: "x" })).toBe(IDLE_FLOW);
  });
});

describe("the password change", () => {
  it("needs the current one, eight characters, the same twice and a real change", () => {
    expect(canChangePassword("old-pass", "new-pass-1", "new-pass-1")).toBe(true);
    expect(canChangePassword("", "new-pass-1", "new-pass-1")).toBe(false);
    expect(canChangePassword("old-pass", "short", "short")).toBe(false);
    expect(canChangePassword("old-pass", "new-pass-1", "new-pass-2")).toBe(false);
    expect(canChangePassword("same-pass", "same-pass", "same-pass")).toBe(false);
  });
  it("names what is wrong, only once something is typed", () => {
    expect(passwordMismatch("a", "", "")).toBe("none");
    expect(passwordMismatch("a", "short", "")).toBe("short");
    expect(passwordMismatch("same-pass", "same-pass", "")).toBe("same");
    expect(passwordMismatch("a", "new-pass-1", "new-pass")).toBe("different");
    expect(passwordMismatch("a", "new-pass-1", "new-pass-1")).toBe("none");
  });
});

describe("words and prompts", () => {
  it("maps the contract's codes and folds the rest", () => {
    expect(accessErrorKey("wrong_password")).toBe("wrong_password");
    expect(accessErrorKey("weak_password")).toBe("weak_password");
    expect(accessErrorKey("password_too_common")).toBe("password_too_common");
    expect(accessErrorKey("nope")).toBe("unknown");
  });
  it("prompts on a first sign-in while the code is off", () => {
    expect(needsSetupPrompt({ first_sign_in: true, email_code_on: false })).toBe(true);
    expect(needsSetupPrompt({ first_sign_in: true, email_code_on: true })).toBe(false);
    expect(needsSetupPrompt({ first_sign_in: false, email_code_on: false })).toBe(false);
    expect(needsSetupPrompt(null)).toBe(false);
  });
});
