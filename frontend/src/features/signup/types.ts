/**
 * Sign-up flow types (docs/design/signup-desktop.dc.html, api map 4.0). One state for the whole
 * page: the form side (step stack), the monitor and the demo box all read it through
 * `useSignupFlow()` (hooks/useSignupFlow.tsx).
 */
import type { SignupChallenge } from "@/lib/api";

export type SignupStep = "phone" | "code" | "profile" | "done";

export type AccountType = "buyer" | "store";

/** Profile fields, in form order. */
export type SignupField =
  "fullName" | "nickname" | "email" | "password" | "passwordConfirm" | "storeUrl";

/** The field the user is in: the monitor lights up where that data goes. */
export type FocusTarget = "phone" | "code" | SignupField | null;

/** Code step: `wrong` shows attempts left for a moment, `locked` needs a new code. */
export type CodeState = "idle" | "checking" | "wrong" | "ok" | "locked";

/** The monitor's "system log" between steps (key = the step just entered). */
export interface Transition {
  key: "code" | "profile" | "done";
  /** `Date.now()` when it started: the monitor shows the log for ~1.5 s. */
  at: number;
}

export interface NicknameCheck {
  status: "idle" | "checking" | "available" | "unavailable" | "invalid";
  /** Error code (nickname_taken, nickname_reserved, nickname_invalid, nickname_not_allowed). */
  reason: string | null;
  /** A free suggestion when taken (`amira` -> `amira.tn`). */
  suggestion: string | null;
}

export interface StoreVerification {
  status: "idle" | "checking" | "verified" | "failed" | "pending_review";
  /** The backend's last check message (shown as is only for `failed`). */
  message: string | null;
}

export interface SignupResultView {
  nickname: string;
  accountType: AccountType;
  emailSent: boolean;
  /** Store accounts: the TL-XXXXXX ownership challenge started at sign-up. */
  storeChallenge: SignupChallenge | null;
}

export interface SignupState {
  step: SignupStep;
  /** 8 digits, without +216. */
  phone: string;
  phoneError: string | null;
  sending: boolean;
  code: string;
  codeState: CodeState;
  attemptsLeft: number;
  /** ms epoch; null before a code was sent. */
  codeExpiresAt: number | null;
  resendAt: number | null;
  /** 429 on start / resend: no new code before this (ms epoch). */
  rateLimitedUntil: number | null;
  signupToken: string | null;
  /** The code was right but the number already has an account: offer sign-in. */
  accountExists: boolean;
  accountType: AccountType;
  fields: Record<SignupField, string>;
  /** Server error codes per field (from the last submit). */
  fieldErrors: Partial<Record<SignupField, string>>;
  nicknameCheck: NicknameCheck;
  focus: FocusTarget;
  submitting: boolean;
  /** A general error code for the current step (network, signup_token_invalid...). */
  formError: string | null;
  transition: Transition | null;
  result: SignupResultView | null;
  storeVerification: StoreVerification;
}
