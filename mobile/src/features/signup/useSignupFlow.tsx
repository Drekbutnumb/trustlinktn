/**
 * The sign-up flow on the phone: the website's one state + actions (frontend/src/features/signup/
 * hooks/useSignupFlow.tsx), every call to the real API, nothing simulated. Server errors come
 * back as codes: per field (`fieldErrors`), per step (`phoneError`, `formError`) or as code states
 * (`wrong` with `attemptsLeft`, `locked`, `accountExists`).
 *
 * The phone adds the page of the profile (one screen per part) and a focus request: a field the
 * server refused opens its page and takes the focus. The screenshot of a store comes from the
 * phone's photos (`pickFiles`) instead of a file input.
 */
import * as Haptics from "expo-haptics";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Platform } from "react-native";

import {
  fileMime,
  getMe,
  nicknameAvailable,
  signup,
  signupStart,
  signupVerifyPhone,
  toApiError,
  toUploadSource,
  uploadEvidence,
  type PickedAsset,
} from "@/lib/api";
import { useAppLocale } from "@/lib/i18n";

import { firstField, pageOfField, PROFILE_PAGES } from "./data";
import {
  CODE_OK_MS,
  deriveSignup,
  EMPTY_SHOT,
  fieldOfError,
  initialSignupState,
  MAX_ATTEMPTS,
  NICKNAME_DEBOUNCE_MS,
  RESEND_SECONDS,
  signupReducer,
  STORE_POLL_MAX,
  STORE_POLL_MS,
  storeBody,
  WRONG_CODE_MS,
  type SignupDerived,
} from "./flow";
import {
  CODE_LENGTH,
  cleanNickname,
  cleanPhone,
  isShotMime,
  isValidPhone,
  nicknameLocalError,
  suggestNickname,
  toE164,
} from "./rules";
import { checkStoreChallenge, getStoreChallenge, submitStoreScreenshot } from "./web/api";
import type { AccountType, FocusTarget, SignupField, SignupState, StoreKind } from "./web/types";

const native = Platform.OS !== "web";
const buzz = (kind: Haptics.NotificationFeedbackType) => {
  if (native) void Haptics.notificationAsync(kind);
};

export interface SignupActions {
  setPhone: (digits: string) => void;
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
  /** Store with a page: a screenshot was picked on the phone; it is imported for real. */
  chooseShot: (asset: PickedAsset) => void;
  /** "Retirer": the screenshot is dropped (nothing was sent to a moderator yet). */
  removeShot: () => void;
  /** "Continuer" with a screenshot: hand it to the moderators. `true` once it went. */
  submitShot: () => Promise<boolean>;
  reset: () => void;
}

/** The phone's own part: the profile page shown, and a field that should take the focus. */
export interface SignupPages {
  page: number;
  setPage: (page: number) => void;
  /** Set when a page must focus a field (a server refusal, a missing field). */
  focusRequest: { field: SignupField; at: number } | null;
  requestFocus: (field: SignupField) => void;
}

export interface SignupFlow {
  state: SignupState;
  derived: SignupDerived;
  actions: SignupActions;
  pages: SignupPages;
}

const SignupFlowContext = createContext<SignupFlow | null>(null);

export function useSignupFlow(): SignupFlow {
  const flow = useContext(SignupFlowContext);
  if (!flow) throw new Error("useSignupFlow() outside <SignupFlowProvider>");
  return flow;
}

export function SignupFlowProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(signupReducer, undefined, initialSignupState);
  const { locale } = useAppLocale();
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

  // ---------- the phone's pages ----------
  const [page, setPageState] = useState(0);
  const [focusRequest, setFocusRequest] = useState<SignupPages["focusRequest"]>(null);
  const setPage = useCallback((next: number) => {
    setPageState(Math.min(Math.max(next, 0), PROFILE_PAGES.length - 1));
  }, []);
  const requestFocus = useCallback((field: SignupField) => {
    setPageState(pageOfField(field));
    setFocusRequest({ field, at: Date.now() });
  }, []);
  const derived = useMemo(() => deriveSignup(state), [state]);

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
      buzz(Haptics.NotificationFeedbackType.Error);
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
        buzz(Haptics.NotificationFeedbackType.Success);
        patch({ codeState: "ok", signupToken: res.signup_token });
        // The profile opens on its first page.
        later(() => {
          setPageState(0);
          dispatch({ type: "go", step: "profile", transition: "profile" });
        }, CODE_OK_MS);
      } catch (error) {
        const e = toApiError(error);
        if (e.code === "otp_invalid") {
          const left =
            typeof e.details.attempts_left === "number"
              ? e.details.attempts_left
              : Math.max(0, s.attemptsLeft - 1);
          buzz(Haptics.NotificationFeedbackType.Error);
          patch({ codeState: left > 0 ? "wrong" : "locked", attemptsLeft: left });
          if (left > 0) later(() => patch({ code: "", codeState: "idle" }), WRONG_CODE_MS);
        } else if (e.code === "otp_locked") {
          buzz(Haptics.NotificationFeedbackType.Error);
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
    const d = deriveSignup(s);
    if (!d.formValid || s.submitting || !s.signupToken) return;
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
      // The menus switch to the account once /me is loaded: a transient failure must not leave a
      // freshly created account looking signed out.
      for (let attempt = 0; attempt < 3; attempt += 1) {
        try {
          await getMe();
          break;
        } catch {
          await new Promise((resolve) => setTimeout(resolve, 400 * (attempt + 1)));
        }
      }
      buzz(Haptics.NotificationFeedbackType.Success);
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
      buzz(Haptics.NotificationFeedbackType.Error);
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
        // The phone: the refused field's page opens and the field takes the focus.
        requestFocus(field);
      } else {
        patch({ submitting: false, formError: e.code });
      }
    }
  }, [locale, patch, requestFocus]);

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
      buzz(
        status === "failed"
          ? Haptics.NotificationFeedbackType.Warning
          : Haptics.NotificationFeedbackType.Success,
      );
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
      if (me.email_verified) buzz(Haptics.NotificationFeedbackType.Success);
      patch({ emailCheck: { status: me.email_verified ? "verified" : "not_yet", error: null } });
    } catch (error) {
      patch({ emailCheck: { status: "failed", error: toApiError(error).code } });
    }
  }, [patch]);

  // ---------- page store: the screenshot import ----------
  /** Bumped on every choose / remove: the answer of an import dropped meanwhile is ignored. */
  const shotRun = useRef(0);
  const shotAbort = useRef<AbortController | null>(null);
  useEffect(() => () => shotAbort.current?.abort(), []);

  const removeShot = useCallback(() => {
    // Being handed to the moderators: too late to take it back.
    if (stateRef.current.shot.status === "sending") return;
    shotRun.current += 1;
    shotAbort.current?.abort();
    shotAbort.current = null;
    patch({ shot: { ...EMPTY_SHOT } });
  }, [patch]);

  const chooseShot = useCallback(
    (asset: PickedAsset) => {
      const status = stateRef.current.shot.status;
      if (status === "uploading" || status === "sending") return;
      const refuse = (error: string) => patch({ shot: { ...EMPTY_SHOT, error } });
      shotRun.current += 1;
      const run = shotRun.current;
      const controller = new AbortController();
      shotAbort.current = controller;
      const name = asset.fileName ?? asset.uri.split("/").pop() ?? "capture";
      patch({
        shot: {
          status: "uploading",
          name,
          size: asset.fileSize ?? 0,
          previewUrl: asset.uri,
          evidenceId: null,
          error: null,
        },
      });
      void (async () => {
        try {
          const file = await toUploadSource(asset);
          if (run !== shotRun.current) return;
          if (!isShotMime(fileMime(file))) {
            refuse("invalid_file_type");
            return;
          }
          if (!asset.fileSize) patch({ shot: { ...stateRef.current.shot, size: file.size } });
          const evidence = await uploadEvidence(file, {
            kind: "profile_screenshot",
            signal: controller.signal,
          });
          if (run !== shotRun.current) return;
          patch({ shot: { ...stateRef.current.shot, status: "ready", evidenceId: evidence.id } });
        } catch (error) {
          if (run !== shotRun.current) return;
          refuse(toApiError(error).code);
        }
      })();
    },
    [patch],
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
        setFocusRequest(null);
        setPageState(0);
        dispatch({ type: "reset" });
      },
    }),
    [
      checkEmail,
      chooseShot,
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

  const pages = useMemo<SignupPages>(
    () => ({ page, setPage, focusRequest, requestFocus }),
    [page, setPage, focusRequest, requestFocus],
  );

  const flow = useMemo<SignupFlow>(
    () => ({ state, derived, actions, pages }),
    [state, derived, actions, pages],
  );
  return <SignupFlowContext.Provider value={flow}>{children}</SignupFlowContext.Provider>;
}

/** The first missing field of the whole form (the last page sends the reader back to it). */
export function firstMissing(derived: SignupDerived): SignupField | null {
  return firstField(derived.missing);
}
