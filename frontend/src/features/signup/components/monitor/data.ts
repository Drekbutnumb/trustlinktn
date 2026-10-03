/**
 * The monitor's lists and small pure helpers (docs/design/signup-desktop.dc.html, right column).
 * Copy lives under `signup.monitor.*`, found by the ids below.
 */
import { formatPhone } from "../../rules";
import type { FocusTarget, SignupStep } from "../../types";

/** The steps the screen counts ("ÉTAPE n/3") and the footer's progress bars follow. */
export const SCREEN_STEPS = ["phone", "code", "profile"] as const satisfies readonly SignupStep[];

/** phone 0, code 1, profile 2, done 3 (= past the last bar). */
export function stepIndex(step: SignupStep): number {
  const index = (SCREEN_STEPS as readonly SignupStep[]).indexOf(step);
  return index < 0 ? SCREEN_STEPS.length : index;
}

export type ProgressState = "done" | "current" | "todo";

/** A footer bar: green once passed, red for the current step, grey after. */
export function progressState(bar: number, step: SignupStep): ProgressState {
  const current = stepIndex(step);
  return bar < current ? "done" : bar === current ? "current" : "todo";
}

/** How long the system log covers the screen after a step change (drawing: 1.5 s). */
export const LOG_MS = 1500;

/** Tilt of the glass frame under the mouse, in degrees (drawing: 4 on X, 5 on Y). */
export const TILT_X_DEG = 4;
export const TILT_Y_DEG = 5;
/** The glare moves this many px per degree of Y tilt (drawing: 26). */
export const GLARE_PX_PER_DEG = 26;

/** Phone scene: where the number never appears, and what it is for. */
export const PHONE_FACTS = ["profile", "communities", "usedFor"] as const;

export type PrivacyRowId = "name" | "email" | "phone" | "password";
export type PrivacyTag = "private" | "neverShown" | "nobody";

export interface PrivacyRow {
  id: PrivacyRowId;
  /** The form fields that light this row up while focused. */
  focus: readonly FocusTarget[];
  tag: PrivacyTag;
}

/** Profile scene: what nobody else sees, in form order. */
export const PRIVACY_ROWS: readonly PrivacyRow[] = [
  { id: "name", focus: ["fullName"], tag: "private" },
  { id: "email", focus: ["email"], tag: "private" },
  { id: "phone", focus: ["phone"], tag: "neverShown" },
  { id: "password", focus: ["password", "passwordConfirm"], tag: "nobody" },
];

/** Code scene: one bar per attempt (backend `otp_max_attempts`). */
export const ATTEMPT_BARS = 5;
export const CODE_LENGTH = 6;

const PHONE_BLANK = "__ ___ ___";
const HIDDEN_DIGIT = "•";

/** `+216 22 123 456` as typed (partial numbers too); `+216 __ ___ ___` before the first digit. */
export function livePhone(digits: string): string {
  return `+216 ${digits ? formatPhone(digits) : PHONE_BLANK}`;
}

/**
 * The SMS bubble's code: only the digits the user typed, the rest hidden (`48••••`). The real
 * code is never on this screen (the page does not know it; the dev inbox of the demo box does).
 */
export function smsDigits(code: string): string {
  return code.slice(0, CODE_LENGTH).padEnd(CODE_LENGTH, HIDDEN_DIGIT);
}

export type PlatformKey = "instagram" | "facebook" | "tiktok" | "tayara" | "trustlinktn" | "other";

/** A detected link platform (`tiktokShare`, `facebook`...) as the store mock names it. */
export function platformKey(platform: string | null | undefined): PlatformKey {
  const p = (platform ?? "").toLowerCase();
  if (p.startsWith("instagram")) return "instagram";
  if (p.startsWith("facebook")) return "facebook";
  if (p.startsWith("tiktok")) return "tiktok";
  if (p.startsWith("tayara")) return "tayara";
  // A store born here: its page is on TrustLinkTN itself (the platform row `trustlinktn`).
  if (p.startsWith("trustlink")) return "trustlinktn";
  return "other";
}
