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
import { fileMime, uploadEvidence } from "@/lib/api/uploads";

import { checkStoreChallenge, getStoreChallenge, submitStoreScreenshot } from "../api";
import {
  CODE_LENGTH,
  checkPassword,
  cleanNickname,
  cleanPhone,
  detectStoreLink,
  isShotMime,
  isValidPhone,
  looksLikeEmail,
  nicknameLocalError,
  storeNameStatus,
  suggestNickname,
  toE164,
  type PasswordCheck,
  type StoreNameStatus,
} from "../rules";
import type {
  AccountType,
  FocusTarget,
  SignupField,
  SignupState,
  SignupStep,
  StoreKind,
  StoreShot,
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

/**
 * Which profile field a server error code belongs to. A text the community filters refused
 * (`phone_number_not_allowed`, `accusation_not_allowed`) names its field; the only free text
 * of this form that is not a nickname is the store's name.
 */
function fieldOfError(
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
function storeBody(s: SignupState) {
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
  setStoreKind: (kind: StoreKind) => void;
  setFocus: (focus: FocusTarget) => void;
  submit: () => Promise<void>;
  verifyStore: () => Promise<void>;
  /** Store born here: "J'ai ouvert le lien" (reads `GET /me`: is the e-mail confirmed?). */
  checkEmail: () => Promise<void>;
  /** Store with a page: a screenshot was chosen; it is imported for real. */
  chooseShot: (file: File) => void;
  /** "Retirer": the screenshot is dropped (nothing was sent to a moderator yet). */
  removeShot: () => void;
  /** "Continuer" with a screenshot: hand it to the moderators. `true` once it went. */
  submitShot: () => Promise<boolean>;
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
    const native = state.accountType === "store" && state.storeKind === "here";
    const storeName = storeNameStatus(f.storeName);
    const missing: SignupField[] = [];
    if (f.fullName.trim().length < 2) missing.push("fullName");
    if (state.nicknameCheck.status !== "available") missing.push("nickname");
    // The e-mail is what verifies a store born here: it is asked for every account, and that
    // one cannot go without it.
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
  }, [state.fields, state.phone, state.nicknameCheck.status, state.accountType, state.storeKind]);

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
        ...storeBody(s),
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
          storeKind: s.accountType === "store" ? s.storeKind : null,
          storeChallenge: res.store_challenge ?? null,
          nativeStore: res.native_store
            ? {
                profileId: res.native_store.profile_id,
                slug: res.native_store.slug,
                url: res.native_store.url,
                name: res.native_store.name,
              }
            : null,
        },
      });
      dispatch({ type: "go", step: "done", transition: "done" });
    } catch (error) {
      const e = toApiError(error);
      const field = fieldOfError(e.code, e.details.field, s.storeKind);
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
      // Verified: the account is now a verified store (its menu and badge follow).
      if (status === "verified") await getMe().catch(() => undefined);
      patch({ storeVerification: { status, message } });
    } catch (error) {
      patch({ storeVerification: { status: "failed", message: toApiError(error).code } });
    }
  }, [patch]);

  // ---------- native store: "J'ai ouvert le lien" ----------
  const checkEmail = useCallback(async () => {
    if (stateRef.current.emailCheck.status === "checking") return;
    patch({ emailCheck: { status: "checking", error: null } });
    try {
      const me = await getMe();
      patch({
        emailCheck: { status: me.email_verified ? "verified" : "not_yet", error: null },
      });
    } catch (error) {
      patch({ emailCheck: { status: "failed", error: toApiError(error).code } });
    }
  }, [patch]);

  // ---------- page store: the screenshot import ----------
  /** Bumped on every choose / remove: the answer of an import that was dropped meanwhile is ignored. */
  const shotRun = useRef(0);
  const shotAbort = useRef<AbortController | null>(null);
  const dropPreview = useCallback(() => {
    const url = stateRef.current.shot.previewUrl;
    if (url && typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(url);
  }, []);
  useEffect(
    () => () => {
      shotAbort.current?.abort();
      const url = stateRef.current.shot.previewUrl;
      if (url && typeof URL.revokeObjectURL === "function") URL.revokeObjectURL(url);
    },
    [],
  );

  const removeShot = useCallback(() => {
    // Being handed to the moderators: too late to take it back.
    if (stateRef.current.shot.status === "sending") return;
    shotRun.current += 1;
    shotAbort.current?.abort();
    shotAbort.current = null;
    dropPreview();
    patch({ shot: { ...EMPTY_SHOT } });
  }, [dropPreview, patch]);

  const chooseShot = useCallback(
    (file: File) => {
      const status = stateRef.current.shot.status;
      if (status === "uploading" || status === "sending") return;
      dropPreview();
      const refuse = (error: string) => patch({ shot: { ...EMPTY_SHOT, error } });
      if (!isShotMime(fileMime(file))) {
        refuse("invalid_file_type");
        return;
      }
      shotRun.current += 1;
      const run = shotRun.current;
      const controller = new AbortController();
      shotAbort.current = controller;
      const previewUrl =
        typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : null;
      patch({
        shot: {
          status: "uploading",
          name: file.name,
          size: file.size,
          previewUrl,
          evidenceId: null,
          error: null,
        },
      });
      uploadEvidence(file, { kind: "profile_screenshot", signal: controller.signal })
        .then((evidence) => {
          if (run !== shotRun.current) return;
          patch({ shot: { ...stateRef.current.shot, status: "ready", evidenceId: evidence.id } });
        })
        .catch((error) => {
          if (run !== shotRun.current) return;
          dropPreview();
          refuse(toApiError(error).code);
        });
    },
    [dropPreview, patch],
  );

  const submitShot = useCallback(async () => {
    const s = stateRef.current;
    const challenge = s.result?.storeChallenge;
    if (!challenge || s.shot.status !== "ready" || !s.shot.evidenceId) return false;
    patch({ shot: { ...s.shot, status: "sending", error: null } });
    try {
      await submitStoreScreenshot(challenge.challenge_id, s.shot.evidenceId);
      patch({
        shot: { ...stateRef.current.shot, status: "sent" },
        storeVerification: { status: "pending_review", message: null },
      });
      return true;
    } catch (error) {
      patch({ shot: { ...stateRef.current.shot, status: "ready", error: toApiError(error).code } });
      return false;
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
      setStoreKind: (storeKind) => {
        // The refusal of the field that goes away would stay on screen under nothing.
        const fieldErrors = { ...stateRef.current.fieldErrors };
        delete fieldErrors.storeUrl;
        delete fieldErrors.storeName;
        patch({ storeKind, fieldErrors });
      },
      setFocus: (focus) => patch({ focus }),
      submit,
      verifyStore,
      checkEmail,
      chooseShot,
      removeShot,
      submitShot,
      reset: () => {
        timers.current.forEach(clearTimeout);
        timers.current = [];
        shotRun.current += 1;
        shotAbort.current?.abort();
        dropPreview();
        dispatch({ type: "reset" });
      },
    }),
    [
      checkEmail,
      chooseShot,
      dropPreview,
      patch,
      removeShot,
      resendCode,
      sendCode,
      setCode,
      submit,
      submitShot,
      verifyStore,
    ],
  );

  const flow = useMemo<SignupFlow>(() => ({ state, derived, actions }), [state, derived, actions]);
  return <SignupFlowContext.Provider value={flow}>{children}</SignupFlowContext.Provider>;
}
