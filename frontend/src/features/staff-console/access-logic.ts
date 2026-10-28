import type { StaffAccess } from "./console-data";
import { MIN_PASSWORD_LENGTH } from "./signin-logic";

export const ACCESS_ERROR_KEYS = [
  "code_invalid",
  "otp_invalid",
  "otp_locked",
  "staff_token_invalid",
  "wrong_password",
  "invalid_credentials",
  "rate_limited",
  "password_too_short",
  "password_too_long",
  "password_too_common",
  "password_contains_personal",
  "weak_password",
  "invalid_input",
  "network_error",
  "service_unavailable",
  "internal_error",
] as const;

export type AccessErrorKey = (typeof ACCESS_ERROR_KEYS)[number] | "unknown";

export function accessErrorKey(code: string): AccessErrorKey {
  return (ACCESS_ERROR_KEYS as readonly string[]).includes(code)
    ? (code as AccessErrorKey)
    : "unknown";
}

export interface SentChallenge {
  sentTo: string;
  until: number;
  at: number;
}

export type CodeFlow =
  | { stage: "idle" }
  | { stage: "sending" }
  | {
      stage: "sent";
      challenge: SentChallenge;
      busy: boolean;
      error: AccessErrorKey | null;
      attemptsLeft: number | null;
    }
  | { stage: "askPassword"; busy: boolean; error: AccessErrorKey | null };

export const IDLE_FLOW: CodeFlow = { stage: "idle" };

export type CodeEvent =
  | { type: "start" }
  | { type: "sent"; sentTo: string; expiresIn: number; now?: number }
  | { type: "confirm" }
  | { type: "turnOff" }
  | { type: "submitPassword" }
  | { type: "failed"; code: string; details?: Readonly<Record<string, unknown>> }
  | { type: "done" }
  | { type: "cancel" };

export function codeFlowReducer(flow: CodeFlow, event: CodeEvent): CodeFlow {
  switch (event.type) {
    case "start":
      return { stage: "sending" };
    case "sent": {
      const now = event.now ?? Date.now();
      return {
        stage: "sent",
        challenge: { sentTo: event.sentTo, until: now + event.expiresIn * 1000, at: now },
        busy: false,
        error: null,
        attemptsLeft: null,
      };
    }
    case "confirm":
      return flow.stage === "sent" ? { ...flow, busy: true, error: null } : flow;
    case "turnOff":
      return { stage: "askPassword", busy: false, error: null };
    case "submitPassword":
      return flow.stage === "askPassword" ? { ...flow, busy: true, error: null } : flow;
    case "failed": {
      const error = accessErrorKey(event.code);
      if (flow.stage === "sending") return IDLE_FLOW;
      if (flow.stage === "sent") {
        if (event.code === "staff_token_invalid" || event.code === "otp_locked") return IDLE_FLOW;
        const left = event.details?.attempts_left;
        return {
          ...flow,
          busy: false,
          error,
          attemptsLeft: typeof left === "number" ? left : flow.attemptsLeft,
        };
      }
      if (flow.stage === "askPassword") return { ...flow, busy: false, error };
      return flow;
    }
    case "done":
    case "cancel":
      return IDLE_FLOW;
  }
}

export function flowBusy(flow: CodeFlow): boolean {
  return flow.stage === "sending" || ("busy" in flow && flow.busy);
}

export function canChangePassword(current: string, next: string, confirm: string): boolean {
  return (
    current.length > 0 &&
    next.length >= MIN_PASSWORD_LENGTH &&
    next === confirm &&
    next !== current
  );
}

export type PasswordMismatch = "none" | "short" | "same" | "different";

export function passwordMismatch(current: string, next: string, confirm: string): PasswordMismatch {
  if (next.length === 0) return "none";
  if (next.length < MIN_PASSWORD_LENGTH) return "short";
  if (next === current) return "same";
  if (confirm.length > 0 && next !== confirm) return "different";
  return "none";
}

export function needsSetupPrompt(access: Pick<StaffAccess, "email_code_on" | "first_sign_in"> | null): boolean {
  return !!access && access.first_sign_in && !access.email_code_on;
}
