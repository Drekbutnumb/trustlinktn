import type { SignupChallenge } from "@/lib/api";

export type SignupStep = "phone" | "code" | "profile" | "done";

export type AccountType = "buyer" | "store";

export type StoreKind = "page" | "here";

export type SignupField =
  "fullName" | "nickname" | "email" | "password" | "passwordConfirm" | "storeUrl" | "storeName";

export type FocusTarget = "phone" | "code" | SignupField | null;

export type CodeState = "idle" | "checking" | "wrong" | "ok" | "locked";

export interface Transition {
  key: "code" | "profile" | "done";
  at: number;
}

export interface NicknameCheck {
  status: "idle" | "checking" | "available" | "unavailable" | "invalid";
  reason: string | null;
  suggestion: string | null;
}

export interface StoreVerification {
  status: "idle" | "checking" | "verified" | "failed" | "pending_review" | "withdrawn";
  message: string | null;
}

export interface EmailCheck {
  status: "idle" | "checking" | "verified" | "not_yet" | "failed";
  error: string | null;
}

export interface StoreShot {
  status: "none" | "uploading" | "ready" | "sending" | "sent";
  name: string;
  size: number;
  previewUrl: string | null;
  evidenceId: string | null;
  error: string | null;
}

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
  storeKind: StoreKind | null;
  storeChallenge: SignupChallenge | null;
  nativeStore: NativeStoreView | null;
}

export interface SignupState {
  step: SignupStep;
  phone: string;
  phoneError: string | null;
  sending: boolean;
  code: string;
  codeState: CodeState;
  attemptsLeft: number;
  codeExpiresAt: number | null;
  resendAt: number | null;
  rateLimitedUntil: number | null;
  signupToken: string | null;
  accountExists: boolean;
  accountType: AccountType;
  storeKind: StoreKind;
  fields: Record<SignupField, string>;
  fieldErrors: Partial<Record<SignupField, string>>;
  nicknameCheck: NicknameCheck;
  focus: FocusTarget;
  submitting: boolean;
  formError: string | null;
  transition: Transition | null;
  result: SignupResultView | null;
  storeVerification: StoreVerification;
  emailCheck: EmailCheck;
  shot: StoreShot;
}
