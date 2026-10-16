/**
 * The pure part of the sign-up flow (website hooks/useSignupFlow.tsx): the first state, the
 * reducer, where a server refusal goes, the store part of the body and the derived values. No
 * React here (unit-tested); the provider is useSignupFlow.tsx.
 */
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
/** How long a wrong code stays on screen before the boxes clear. */
export const WRONG_CODE_MS = 1300;
/** "Numéro confirmé" before the profile opens. */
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

/** No screenshot chosen. */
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

/**
 * Which profile field a server error code belongs to. A text the community filters refused
 * (`phone_number_not_allowed`, `accusation_not_allowed`) names its field; the only free text
 * of this form that is not a nickname is the store's name.
 */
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

/**
 * The store part of the sign-up body: nothing for a buyer (`store_url: null`, as always), the link
 * for a store with a page, the name for a store born here (and then no link at all).
 */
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
  /** A store account that starts here (its name, then the e-mail), not one with a page. */
  native: boolean;
  /** The live hint under the store's name. */
  storeName: StoreNameStatus;
  /** Profile fields still missing or invalid. */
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
  // The e-mail is what verifies a store born here: it is asked for every account.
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

/** Which ending: a buyer's, a store with a page (its code), a store born here (its e-mail). */
export function endingKind(
  accountType: SignupState["accountType"],
  storeKind: StoreKind | null,
): "buyer" | "store" | "native" {
  if (accountType !== "store") return "buyer";
  return storeKind === "here" ? "native" : "store";
}
