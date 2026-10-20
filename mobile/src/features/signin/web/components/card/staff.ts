import { waitFor, type Wait } from "../../hooks/useSecondsLeft";
import type { CodeState } from "../sms/types";

export const STAFF_CODE_REQUIRED = "staff_code_required";

export interface StaffChallenge {
  token: string;
  wait: Wait;
}

export function staffChallengeOf(
  code: string,
  details: Readonly<Record<string, unknown>>,
  now: number = Date.now(),
): StaffChallenge | null {
  if (code !== STAFF_CODE_REQUIRED) return null;
  const token = details.staff_token;
  if (typeof token !== "string" || token === "") return null;
  const seconds = typeof details.expires_in === "number" ? details.expires_in : 300;
  return { token, wait: waitFor(seconds, now) };
}

export function staffCodeState(error: string | null, busy: boolean): CodeState {
  if (busy) return "checking";
  if (error === "otp_locked") return "locked";
  if (error) return "wrong";
  return "idle";
}
