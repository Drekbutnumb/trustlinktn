// SYNCED FROM frontend/src/features/signup/types.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
/**
 * Sign-up flow types (docs/design/signup-desktop.dc.html, api map 4.0). One state for the whole
 * page: the form side (step stack), the monitor and the demo box all read it through
 * `useSignupFlow()` (hooks/useSignupFlow.tsx).
 */
import type { SignupChallenge } from "@/lib/api";

export type SignupStep = "phone" | "code" | "profile" | "done";

export type AccountType = "buyer" | "store";

/**
 * A store account either has a page elsewhere (`page`: the link, then a code in its bio) or
 * starts here (`here`: its name, then the e-mail confirmation). Docs: decisions.md, "Two kinds
 * of store at sign-up".
 */
export type StoreKind = "page" | "here";

/** Profile fields, in form order. */
export type SignupField =
  "fullName" | "nickname" | "email" | "password" | "passwordConfirm" | "storeUrl" | "storeName";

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

/**
 * "J'ai ouvert le lien" of a store born here: `GET /me` is read again and `email_verified`
 * says whether the link was opened (`not_yet`: it was not, or not for this address).
 */
export interface EmailCheck {
  status: "idle" | "checking" | "verified" | "not_yet" | "failed";
  /** The error code when `failed`. */
  error: string | null;
}

/**
 * The screenshot a store with a page imports when the code cannot go in its bio. `uploading`:
 * the bytes are on their way; `ready`: stored, nothing sent to a moderator yet ("Retirer" still
 * drops it for good); `sending`: "Continuer" is handing it to the moderators; `sent`: done.
 * `error` is the code of the last refusal (the file was refused, or the hand-over failed).
 */
export interface StoreShot {
  status: "none" | "uploading" | "ready" | "sending" | "sent";
  name: string;
  size: number;
  /** An object URL of the chosen file (the thumbnail); revoked when the file is dropped. */
  previewUrl: string | null;
  /** The completed `profile_screenshot` upload, once `ready`. */
  evidenceId: string | null;
  error: string | null;
}

/** A store born here, as the API created it. */
export interface NativeStoreView {
  profileId: string;
  slug: string;
  url: string;
  name: string;
}

export interface SignupResultView {
  nickname: string;
  accountType: AccountType;
  emailSent: boolean;
  /** Store accounts: which kind was asked (null for a buyer). */
  storeKind: StoreKind | null;
  /** Store with a page elsewhere: the TL-XXXXXX ownership challenge started at sign-up. */
  storeChallenge: SignupChallenge | null;
  /** Store born here: its page on TrustLinkTN. */
  nativeStore: NativeStoreView | null;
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
  /** For a store: has a page elsewhere (`page`, the default) or starts here (`here`). */
  storeKind: StoreKind;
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
  /** Store born here: the e-mail check of the ending. */
  emailCheck: EmailCheck;
  /** Store with a page: the screenshot import of the ending. */
  shot: StoreShot;
}
