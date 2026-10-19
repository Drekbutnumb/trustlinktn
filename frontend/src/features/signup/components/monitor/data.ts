import { formatPhone } from "../../rules";
import type { FocusTarget, SignupStep } from "../../types";

export const SCREEN_STEPS = ["phone", "code", "profile"] as const satisfies readonly SignupStep[];

export function stepIndex(step: SignupStep): number {
  const index = (SCREEN_STEPS as readonly SignupStep[]).indexOf(step);
  return index < 0 ? SCREEN_STEPS.length : index;
}

export type ProgressState = "done" | "current" | "todo";

export function progressState(bar: number, step: SignupStep): ProgressState {
  const current = stepIndex(step);
  return bar < current ? "done" : bar === current ? "current" : "todo";
}

export const LOG_MS = 1500;

export const TILT_X_DEG = 4;
export const TILT_Y_DEG = 5;
export const GLARE_PX_PER_DEG = 26;

export const PHONE_FACTS = ["profile", "communities", "usedFor"] as const;

export type PrivacyRowId = "name" | "email" | "phone" | "password";
export type PrivacyTag = "private" | "neverShown" | "nobody";

export interface PrivacyRow {
  id: PrivacyRowId;
  focus: readonly FocusTarget[];
  tag: PrivacyTag;
}

export const PRIVACY_ROWS: readonly PrivacyRow[] = [
  { id: "name", focus: ["fullName"], tag: "private" },
  { id: "email", focus: ["email"], tag: "private" },
  { id: "phone", focus: ["phone"], tag: "neverShown" },
  { id: "password", focus: ["password", "passwordConfirm"], tag: "nobody" },
];

export const ATTEMPT_BARS = 5;
export const CODE_LENGTH = 6;

const PHONE_BLANK = "__ ___ ___";
const HIDDEN_DIGIT = "•";

export function livePhone(digits: string): string {
  return `+216 ${digits ? formatPhone(digits) : PHONE_BLANK}`;
}

export function smsDigits(code: string): string {
  return code.slice(0, CODE_LENGTH).padEnd(CODE_LENGTH, HIDDEN_DIGIT);
}

export type PlatformKey = "instagram" | "facebook" | "tiktok" | "tayara" | "trustlinktn" | "other";

export function platformKey(platform: string | null | undefined): PlatformKey {
  const p = (platform ?? "").toLowerCase();
  if (p.startsWith("instagram")) return "instagram";
  if (p.startsWith("facebook")) return "facebook";
  if (p.startsWith("tiktok")) return "tiktok";
  if (p.startsWith("tayara")) return "tayara";
  if (p.startsWith("trustlink")) return "trustlinktn";
  return "other";
}
