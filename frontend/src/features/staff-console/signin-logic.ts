export const SIGNIN_ERROR_KEYS = [
  "invalid_credentials",
  "rate_limited",
  "account_inactive",
  "staff_token_invalid",
  "code_invalid",
  "network_error",
  "service_unavailable",
  "internal_error",
  "invalid_input",
] as const;

export type SignInErrorKey = (typeof SIGNIN_ERROR_KEYS)[number] | "unknown";

export function signInErrorKey(code: string): SignInErrorKey {
  return (SIGNIN_ERROR_KEYS as readonly string[]).includes(code)
    ? (code as SignInErrorKey)
    : "unknown";
}

export const STAFF_CODE_REQUIRED = "staff_code_required";
export const CODE_LENGTH = 6;
export const MIN_PASSWORD_LENGTH = 8;
const DEFAULT_CODE_SECONDS = 600;

export interface CodeChallenge {
  token: string;
  sentTo: string;
  until: number;
  at: number;
}

export function challengeOf(
  details: Readonly<Record<string, unknown>>,
  now: number = Date.now(),
): CodeChallenge | null {
  const token = details.staff_token;
  if (typeof token !== "string" || token === "") return null;
  const seconds =
    typeof details.expires_in === "number" && details.expires_in > 0
      ? details.expires_in
      : DEFAULT_CODE_SECONDS;
  const sentTo = typeof details.sent_to === "string" ? details.sent_to : "";
  return { token, sentTo, until: now + seconds * 1000, at: now };
}

export type SignInStep = "credentials" | "code";

export interface SignInState {
  step: SignInStep;
  busy: boolean;
  error: SignInErrorKey | null;
  attemptsLeft: number | null;
  challenge: CodeChallenge | null;
  lockedUntil: number | null;
}

export const INITIAL_SIGN_IN: SignInState = {
  step: "credentials",
  busy: false,
  error: null,
  attemptsLeft: null,
  challenge: null,
  lockedUntil: null,
};

export type SignInEvent =
  | { type: "submit" }
  | {
      type: "failed";
      code: string;
      details?: Readonly<Record<string, unknown>>;
      retryAfterSeconds?: number | null;
      now?: number;
    }
  | { type: "back" }
  | { type: "edit" };

export function signInReducer(state: SignInState, event: SignInEvent): SignInState {
  switch (event.type) {
    case "submit":
      return { ...state, busy: true, error: null };
    case "edit":
      return state.error ? { ...state, error: null } : state;
    case "back":
      return { ...INITIAL_SIGN_IN, lockedUntil: state.lockedUntil };
    case "failed": {
      const now = event.now ?? Date.now();
      const details = event.details ?? {};
      if (event.code === STAFF_CODE_REQUIRED) {
        const challenge = challengeOf(details, now);
        if (challenge)
          return { ...state, busy: false, step: "code", challenge, error: null, attemptsLeft: null };
        return { ...state, busy: false, error: "unknown" };
      }
      if (event.code === "staff_token_invalid")
        return {
          ...INITIAL_SIGN_IN,
          lockedUntil: state.lockedUntil,
          error: "staff_token_invalid",
        };
      if (event.code === "code_invalid") {
        const left = details.attempts_left;
        return {
          ...state,
          busy: false,
          error: "code_invalid",
          attemptsLeft: typeof left === "number" ? left : null,
        };
      }
      if (event.code === "rate_limited") {
        const seconds = event.retryAfterSeconds ?? null;
        return {
          ...state,
          busy: false,
          error: "rate_limited",
          lockedUntil: seconds ? now + seconds * 1000 : state.lockedUntil,
        };
      }
      return { ...state, busy: false, error: signInErrorKey(event.code) };
    }
  }
}

export function secondsLeft(until: number | null, now: number = Date.now()): number {
  if (!until) return 0;
  return Math.max(0, Math.ceil((until - now) / 1000));
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

export function isEmailLike(value: string): boolean {
  return EMAIL.test(value.trim());
}

export function canSubmitCredentials(
  email: string,
  password: string,
  state: Pick<SignInState, "busy" | "lockedUntil">,
  now: number = Date.now(),
): boolean {
  if (state.busy) return false;
  if (secondsLeft(state.lockedUntil, now) > 0) return false;
  return isEmailLike(email) && password.length >= MIN_PASSWORD_LENGTH;
}

export function digitsOnly(raw: string, length: number = CODE_LENGTH): string {
  return raw.replace(/\D/g, "").slice(0, length);
}

export function formatClock(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s < 10 ? "0" : ""}${s}`;
}
