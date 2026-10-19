import {
  checkPassword,
  detectStoreLink,
  isValidPhone,
  looksLikeEmail,
  storeNameStatus,
  type PasswordCheck,
  type StoreNameStatus,
} from "./rules";
import type {
  SignupField,
  SignupState,
  SignupStep,
  StoreKind,
  StoreShot,
  Transition,
} from "./web/types";

export const MAX_ATTEMPTS = 5;
export const RESEND_SECONDS = 60;
export const WRONG_CODE_MS = 1300;
export const CODE_OK_MS = 700;
export const NICKNAME_DEBOUNCE_MS = 350;
export const STORE_POLL_MS = 2000;
export const STORE_POLL_MAX = 30;

export const EMPTY_FIELDS: Record<SignupField, string> = {
  fullName: "",
  nickname: "",
  email: "",
  password: "",
  passwordConfirm: "",
  storeUrl: "",
  storeName: "",
};

export const EMPTY_SHOT: StoreShot = {
  status: "none",
  name: "",
  size: 0,
  previewUrl: null,
  evidenceId: null,
  error: null,
};

export function initialSignupState(): SignupState {
  return {
    step: "phone",
    phone: "",
    phoneError: null,
    sending: false,
    code: "",
    codeState: "idle",
    attemptsLeft: MAX_ATTEMPTS,
    codeExpiresAt: null,
    resendAt: null,
    rateLimitedUntil: null,
    signupToken: null,
    accountExists: false,
    accountType: "buyer",
    storeKind: "page",
    fields: { ...EMPTY_FIELDS },
    fieldErrors: {},
    nicknameCheck: { status: "idle", reason: null, suggestion: null },
    focus: null,
    submitting: false,
    formError: null,
    transition: null,
    result: null,
    storeVerification: { status: "idle", message: null },
    emailCheck: { status: "idle", error: null },
    shot: { ...EMPTY_SHOT },
  };
}

export type SignupAction =
  | { type: "patch"; patch: Partial<SignupState> }
  | { type: "field"; field: SignupField; value: string }
  | { type: "go"; step: SignupStep; transition: Transition["key"] | null }
  | { type: "reset" };

export function signupReducer(state: SignupState, action: SignupAction): SignupState {
  switch (action.type) {
    case "patch":
      return { ...state, ...action.patch };
    case "field": {
      const fieldErrors = { ...state.fieldErrors };
      delete fieldErrors[action.field];
      return { ...state, fields: { ...state.fields, [action.field]: action.value }, fieldErrors };
    }
    case "go":
      return {
        ...state,
        step: action.step,
        focus: null,
        formError: null,
        transition: action.transition
          ? { key: action.transition, at: Date.now() }
          : state.transition,
      };
    case "reset":
      return initialSignupState();
  }
}

export function fieldOfError(
  code: string,
  serverField: unknown,
  storeKind: StoreKind,
): SignupField | null {
  if (code === "full_name_invalid") return "fullName";
  if (
    code === "store_name_required" ||
    code === "store_name_taken" ||
    code === "store_name_invalid"
  )
    return "storeName";
  if (code === "phone_number_not_allowed" || code === "accusation_not_allowed") {
    if (serverField === "store_name") return "storeName";
    return serverField === undefined && storeKind === "here" ? "storeName" : null;
  }
  if (code.startsWith("nickname_")) return "nickname";
  if (code.startsWith("email_")) return "email";
  if (code.startsWith("password_")) return "password";
  if (
    [
      "store_url_required",
      "not_a_store",
      "profile_link_needed",
      "store_already_verified",
      "invalid_identifier",
    ].includes(code)
  ) {
    return "storeUrl";
  }
  return null;
}

export function storeBody(s: SignupState) {
  if (s.accountType !== "store") return { store_url: null };
  if (s.storeKind === "here") {
    return { store_kind: "here" as const, store_name: s.fields.storeName.trim() };
  }
  return { store_kind: "page" as const, store_url: s.fields.storeUrl.trim() };
}

export interface SignupDerived {
  phoneValid: boolean;
  password: PasswordCheck;
  passwordsMatch: boolean;
  emailValid: boolean;
  store: ReturnType<typeof detectStoreLink>;
  native: boolean;
  storeName: StoreNameStatus;
  missing: SignupField[];
  formValid: boolean;
}

export function deriveSignup(state: SignupState): SignupDerived {
  const f = state.fields;
  const phoneValid = isValidPhone(state.phone);
  const password = checkPassword(f.password, { nickname: f.nickname, phone: state.phone });
  const passwordsMatch = f.passwordConfirm.length > 0 && f.passwordConfirm === f.password;
  const emailValid = looksLikeEmail(f.email);
  const store = detectStoreLink(f.storeUrl);
  const native = state.accountType === "store" && state.storeKind === "here";
  const storeName = storeNameStatus(f.storeName);
  const missing: SignupField[] = [];
  if (f.fullName.trim().length < 2) missing.push("fullName");
  if (state.nicknameCheck.status !== "available") missing.push("nickname");
  if (!emailValid) missing.push("email");
  if (!password.allOk) missing.push("password");
  if (!passwordsMatch) missing.push("passwordConfirm");
  if (state.accountType === "store") {
    if (native) {
      if (storeName !== "ok") missing.push("storeName");
    } else if (!store) {
      missing.push("storeUrl");
    }
  }
  return {
    phoneValid,
    password,
    passwordsMatch,
    emailValid,
    store,
    native,
    storeName,
    missing,
    formValid: missing.length === 0,
  };
}

export function endingKind(
  accountType: SignupState["accountType"],
  storeKind: StoreKind | null,
): "buyer" | "store" | "native" {
  if (accountType !== "store") return "buyer";
  return storeKind === "here" ? "native" : "store";
}
