"use client";

/**
 * The sign-up flow: one state + actions for the whole page (form side, monitor, demo box).
 * Every call goes to the real API (api map 4.0); nothing is simulated. Server errors come back
 * as codes: per field (`fieldErrors`), per step (`phoneError`, `formError`) or as code-step
 * states (`wrong` with `attemptsLeft`, `locked`, `accountExists`).
 */
import { useLocale } from "next-intl";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from "react";

import {
  getMe,
  nicknameAvailable,
  signup,
  signupStart,
  signupVerifyPhone,
  toApiError,
  type Language,
} from "@/lib/api";

import { checkStoreChallenge, getStoreChallenge } from "../api";
import {
  CODE_LENGTH,
  checkPassword,
  cleanNickname,
  cleanPhone,
  detectStoreLink,
  isValidPhone,
  looksLikeEmail,
  nicknameLocalError,
  suggestNickname,
  toE164,
  type PasswordCheck,
} from "../rules";
import type {
  AccountType,
  FocusTarget,
  SignupField,
  SignupState,
  SignupStep,
  Transition,
} from "../types";

const MAX_ATTEMPTS = 5;
const RESEND_SECONDS = 60;
/** How long a wrong code stays on screen before the boxes clear. */
const WRONG_CODE_MS = 1300;
/** "Numéro confirmé" before the profile opens. */
const CODE_OK_MS = 700;
const NICKNAME_DEBOUNCE_MS = 350;
const STORE_POLL_MS = 2000;
const STORE_POLL_MAX = 30;

const EMPTY_FIELDS: Record<SignupField, string> = {
  fullName: "",
  nickname: "",
  email: "",
  password: "",
  passwordConfirm: "",
  storeUrl: "",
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
    fields: { ...EMPTY_FIELDS },
    fieldErrors: {},
    nicknameCheck: { status: "idle", reason: null, suggestion: null },
    focus: null,
    submitting: false,
    formError: null,
    transition: null,
    result: null,
    storeVerification: { status: "idle", message: null },
  };
}

type Action =
  | { type: "patch"; patch: Partial<SignupState> }
  | { type: "field"; field: SignupField; value: string }
  | { type: "go"; step: SignupStep; transition: Transition["key"] | null }
  | { type: "reset" };

function reducer(state: SignupState, action: Action): SignupState {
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

/** Which profile field a server error code belongs to. */
function fieldOfError(code: string): SignupField | null {
  if (code === "full_name_invalid") return "fullName";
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

export interface SignupDerived {
  phoneValid: boolean;
  password: PasswordCheck;
  passwordsMatch: boolean;
  emailValid: boolean;
  store: ReturnType<typeof detectStoreLink>;
  /** Profile fields still missing or invalid (the submit button says how many). */
  missing: SignupField[];
  formValid: boolean;
}

export interface SignupActions {
  setPhone: (raw: string) => void;
  sendCode: () => Promise<void>;
  setCode: (raw: string) => void;
  resendCode: () => Promise<void>;
  changeNumber: () => void;
  setField: (field: SignupField, value: string) => void;
  useNicknameSuggestion: () => void;
  setAccountType: (type: AccountType) => void;
  setFocus: (focus: FocusTarget) => void;
  submit: () => Promise<void>;
  verifyStore: () => Promise<void>;
  reset: () => void;
}

export interface SignupFlow {
  state: SignupState;
  derived: SignupDerived;
  actions: SignupActions;
}

const SignupFlowContext = createContext<SignupFlow | null>(null);

export function useSignupFlow(): SignupFlow {
  const flow = useContext(SignupFlowContext);
  if (!flow) throw new Error("useSignupFlow() outside <SignupFlowProvider>");
  return flow;
}

export function SignupFlowProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, undefined, initialSignupState);
  const locale = useLocale() as Language;
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const later = useCallback((fn: () => void, ms: number) => {
    timers.current.push(setTimeout(fn, ms));
  }, []);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const patch = useCallback((p: Partial<SignupState>) => dispatch({ type: "patch", patch: p }), []);

  // ---------- derived ----------
  const derived = useMemo<SignupDerived>(() => {
    const f = state.fields;
    const phoneValid = isValidPhone(state.phone);
    const password = checkPassword(f.password, { nickname: f.nickname, phone: state.phone });
    const passwordsMatch = f.passwordConfirm.length > 0 && f.passwordConfirm === f.password;
    const emailValid = looksLikeEmail(f.email);
    const store = detectStoreLink(f.storeUrl);
    const missing: SignupField[] = [];
    if (f.fullName.trim().length < 2) missing.push("fullName");
    if (state.nicknameCheck.status !== "available") missing.push("nickname");
    if (!emailValid) missing.push("email");
    if (!password.allOk) missing.push("password");
    if (!passwordsMatch) missing.push("passwordConfirm");
    if (state.accountType === "store" && !store) missing.push("storeUrl");
    return {
      phoneValid,
      password,
      passwordsMatch,
      emailValid,
      store,
      missing,
      formValid: missing.length === 0,
    };
  }, [state.fields, state.phone, state.nicknameCheck.status, state.accountType]);

  // ---------- live nickname check (debounced, stale answers dropped) ----------
  const nickname = state.fields.nickname;
  useEffect(() => {
    if (!nickname) {
      patch({ nicknameCheck: { status: "idle", reason: null, suggestion: null } });
      return;
    }
    const local = nicknameLocalError(nickname);
    if (local) {
      patch({ nicknameCheck: { status: "invalid", reason: local, suggestion: null } });
      return;
    }
    patch({ nicknameCheck: { status: "checking", reason: null, suggestion: null } });
    const controller = new AbortController();
    const timer = setTimeout(() => {
      nicknameAvailable(nickname, { signal: controller.signal })
        .then((res) => {
          const reason = res.available ? null : (res.reason ?? "nickname_taken");
          patch({
            nicknameCheck: {
              status: res.available ? "available" : "unavailable",
              reason,
              suggestion: reason === "nickname_taken" ? suggestNickname(nickname) : null,
            },
          });
        })
        .catch(() => {
          if (!controller.signal.aborted)
            patch({ nicknameCheck: { status: "idle", reason: null, suggestion: null } });
        });
    }, NICKNAME_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [nickname, patch]);

  // ---------- actions ----------
  const sendCode = useCallback(async () => {
    const s = stateRef.current;
    if (!isValidPhone(s.phone) || s.sending) return;
    patch({ sending: true, phoneError: null });
    try {
      const res = await signupStart(toE164(s.phone));
      const now = Date.now();
      patch({
        sending: false,
        code: "",
        codeState: "idle",
        attemptsLeft: MAX_ATTEMPTS,
        codeExpiresAt: now + res.expires_in * 1000,
        resendAt: now + RESEND_SECONDS * 1000,
        accountExists: false,
      });
      dispatch({ type: "go", step: "code", transition: "code" });
    } catch (error) {
      const e = toApiError(error);
      patch({
        sending: false,
        phoneError: e.code,
        rateLimitedUntil: e.retryAfterSeconds ? Date.now() + e.retryAfterSeconds * 1000 : null,
      });
    }
  }, [patch]);

  const verifyCode = useCallback(
    async (code: string) => {
      const s = stateRef.current;
      patch({ codeState: "checking", formError: null });
      try {
        const res = await signupVerifyPhone(toE164(s.phone), code);
        patch({ codeState: "ok", signupToken: res.signup_token });
        later(() => dispatch({ type: "go", step: "profile", transition: "profile" }), CODE_OK_MS);
      } catch (error) {
        const e = toApiError(error);
        if (e.code === "otp_invalid") {
          const left =
            typeof e.details.attempts_left === "number"
              ? e.details.attempts_left
              : Math.max(0, s.attemptsLeft - 1);
          patch({ codeState: left > 0 ? "wrong" : "locked", attemptsLeft: left });
          if (left > 0) later(() => patch({ code: "", codeState: "idle" }), WRONG_CODE_MS);
        } else if (e.code === "otp_locked") {
          patch({ codeState: "locked", attemptsLeft: 0 });
        } else if (e.code === "account_exists") {
          patch({ codeState: "ok", accountExists: true });
        } else {
          patch({ codeState: "idle", code: "", formError: e.code });
        }
      }
    },
    [later, patch],
  );

  const setCode = useCallback(
    (raw: string) => {
      const s = stateRef.current;
      if (s.codeState === "checking" || s.codeState === "ok" || s.codeState === "locked") return;
      const code = raw.replace(/\D/g, "").slice(0, CODE_LENGTH);
      patch({ code, codeState: "idle" });
      if (code.length === CODE_LENGTH) void verifyCode(code);
    },
    [patch, verifyCode],
  );

  const resendCode = useCallback(async () => {
    const s = stateRef.current;
    if (s.resendAt && Date.now() < s.resendAt) return;
    patch({ sending: true, formError: null });
    try {
      const res = await signupStart(toE164(s.phone));
      const now = Date.now();
      patch({
        sending: false,
        code: "",
        codeState: "idle",
        attemptsLeft: MAX_ATTEMPTS,
        codeExpiresAt: now + res.expires_in * 1000,
        resendAt: now + RESEND_SECONDS * 1000,
      });
    } catch (error) {
      const e = toApiError(error);
      patch({
        sending: false,
        formError: e.code,
        rateLimitedUntil: e.retryAfterSeconds ? Date.now() + e.retryAfterSeconds * 1000 : null,
      });
    }
  }, [patch]);

  const submit = useCallback(async () => {
    const s = stateRef.current;
    if (!derived.formValid || s.submitting || !s.signupToken) return;
    patch({ submitting: true, formError: null, fieldErrors: {} });
    try {
      const f = s.fields;
      const res = await signup(s.signupToken, {
        full_name: f.fullName.trim(),
        nickname: f.nickname,
        email: f.email.trim(),
        password: f.password,
        account_type: s.accountType,
        store_url: s.accountType === "store" ? f.storeUrl.trim() : null,
        language: locale,
      });
      // The header switches to the account once /me is loaded: a transient failure must not
      // leave a freshly created account looking signed out.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          await getMe();
          break;
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
        }
      }
      patch({
        submitting: false,
        result: {
          nickname: f.nickname,
          accountType: s.accountType,
          emailSent: res.email_verification_sent,
          storeChallenge: res.store_challenge ?? null,
        },
      });
      dispatch({ type: "go", step: "done", transition: "done" });
    } catch (error) {
      const e = toApiError(error);
      const field = fieldOfError(e.code);
      if (e.code === "signup_token_invalid") {
        // Back to the phone step first: "go" clears formError, the code must survive it.
        dispatch({ type: "go", step: "phone", transition: null });
        patch({
          submitting: false,
          signupToken: null,
          code: "",
          codeState: "idle",
          formError: e.code,
        });
      } else if (e.code === "account_exists") {
        patch({ submitting: false, accountExists: true });
      } else if (field) {
        patch({
          submitting: false,
          fieldErrors: { [field]: e.code },
          focus: field,
          ...(field === "nickname"
            ? {
                nicknameCheck: {
                  status: "unavailable",
                  reason: e.code,
                  suggestion: suggestNickname(s.fields.nickname),
                },
              }
            : {}),
        });
      } else {
        patch({ submitting: false, formError: e.code });
      }
    }
  }, [derived.formValid, locale, patch]);

  const verifyStore = useCallback(async () => {
    const s = stateRef.current;
    const challenge = s.result?.storeChallenge;
    if (!challenge || s.storeVerification.status === "checking") return;
    patch({ storeVerification: { status: "checking", message: null } });
    try {
      let current = await checkStoreChallenge(challenge.challenge_id);
      for (let i = 0; i < STORE_POLL_MAX && current.status === "checking"; i += 1) {
        await new Promise((resolve) => setTimeout(resolve, STORE_POLL_MS));
        current = await getStoreChallenge(challenge.challenge_id);
      }
      const status =
        current.status === "verified"
          ? "verified"
          : current.status === "pending_review"
            ? "pending_review"
            : "failed";
      // Still "checking" after ~1 min of polling: stop spinning, let the owner retry.
      const message =
        current.status === "checking" ? "check_timeout" : (current.last_check_message ?? null);
      patch({ storeVerification: { status, message } });
    } catch (error) {
      patch({ storeVerification: { status: "failed", message: toApiError(error).code } });
    }
  }, [patch]);

  const actions = useMemo<SignupActions>(
    () => ({
      setPhone: (raw) => patch({ phone: cleanPhone(raw), phoneError: null }),
      sendCode,
      setCode,
      resendCode,
      changeNumber: () => {
        patch({ code: "", codeState: "idle", signupToken: null, accountExists: false });
        dispatch({ type: "go", step: "phone", transition: null });
      },
      setField: (field, value) =>
        dispatch({
          type: "field",
          field,
          value: field === "nickname" ? cleanNickname(value) : value,
        }),
      useNicknameSuggestion: () => {
        const suggestion = stateRef.current.nicknameCheck.suggestion;
        if (suggestion) dispatch({ type: "field", field: "nickname", value: suggestion });
      },
      setAccountType: (accountType) => patch({ accountType }),
      setFocus: (focus) => patch({ focus }),
      submit,
      verifyStore,
      reset: () => {
        timers.current.forEach(clearTimeout);
        timers.current = [];
        dispatch({ type: "reset" });
      },
    }),
    [patch, resendCode, sendCode, setCode, submit, verifyStore],
  );

  const flow = useMemo<SignupFlow>(() => ({ state, derived, actions }), [state, derived, actions]);
  return <SignupFlowContext.Provider value={flow}>{children}</SignupFlowContext.Provider>;
}
