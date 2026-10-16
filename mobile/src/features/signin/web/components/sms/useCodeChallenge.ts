// SYNCED FROM frontend/src/features/signin/components/sms/useCodeChallenge.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
"use client";

/**
 * The number -> SMS code part shared by the "Code SMS" tab and "Mot de passe oublié": the
 * number as typed, the send (`requestOtp` / `passwordResetStart`), the six-digit code sent by
 * itself at the 6th digit, and what the API answers: `otp_invalid` with
 * `details.attempts_left` (red boxes, cleared after a moment), `otp_locked` (a new code is
 * needed), `rate_limited` with its countdown, `no_account` (the code was right but the number
 * has no account: offer sign-up). Answers that come back after the visitor moved on (changed
 * the number, left the screen) are dropped.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { toApiError } from "@/lib/api";

import { cleanCode, CODE_LENGTH, editedPhone, isValidPhone, toE164 } from "./phone";
import type { CodeState } from "./types";

/** The backend's attempts per code (the API says the real number after a wrong one). */
const MAX_ATTEMPTS = 5;
/** How long a wrong code stays on screen before the boxes clear. */
export const WRONG_CODE_MS = 1300;

export interface ChallengeState {
  step: "phone" | "code";
  /** National digits, as typed (0 to 8). */
  digits: string;
  sending: boolean;
  /** Error of the number step (send refused). */
  phoneError: string | null;
  code: string;
  codeState: CodeState;
  attemptsLeft: number;
  /** Error of the code step (resend refused, `no_account`, network...). */
  codeError: string | null;
  /** When the code stops working (ms epoch), from `expires_in`. */
  expiresAt: number | null;
  /** `expires_in` of the last send, in seconds ("5 minutes"). */
  ttlSeconds: number | null;
  /** End of a `rate_limited` wait (ms epoch) when the API said when to retry. */
  rateLimitedUntil: number | null;
  /** The number step came back from the code step: focus the field. */
  phoneFocus: boolean;
}

const INITIAL: ChallengeState = {
  step: "phone",
  digits: "",
  sending: false,
  phoneError: null,
  code: "",
  codeState: "idle",
  attemptsLeft: MAX_ATTEMPTS,
  codeError: null,
  expiresAt: null,
  ttlSeconds: null,
  rateLimitedUntil: null,
  phoneFocus: false,
};

export interface CodeChallengeOptions {
  /** Sends the code; resolves with `expires_in` (seconds). */
  send: (e164: string) => Promise<{ expires_in: number }>;
  /** Checks the code and moves the flow on; throws the API error when refused. */
  verify: (e164: string, code: string) => Promise<void>;
}

export interface CodeChallenge {
  state: ChallengeState;
  /** The number is complete (8 digits, Tunisian). */
  phoneValid: boolean;
  /** `+216…` once complete, else null. */
  e164: string | null;
  setPhone: (raw: string, caret: number | null) => void;
  send: () => Promise<void>;
  setCode: (raw: string) => void;
  resend: () => Promise<void>;
  changeNumber: () => void;
}

export function useCodeChallenge({ send, verify }: CodeChallengeOptions): CodeChallenge {
  const [state, setState] = useState<ChallengeState>(INITIAL);
  const stateRef = useRef(state);
  const optionsRef = useRef({ send, verify });
  useEffect(() => {
    stateRef.current = state;
    optionsRef.current = { send, verify };
  });

  // A generation number: an answer for an older generation (number changed, code resent,
  // screen left) is dropped.
  const generation = useRef(0);
  const wrongTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearWrongTimer = () => {
    if (wrongTimer.current) clearTimeout(wrongTimer.current);
    wrongTimer.current = null;
  };
  useEffect(
    () => () => {
      generation.current += 1;
      clearWrongTimer();
    },
    [],
  );

  const patch = useCallback((next: Partial<ChallengeState>) => {
    stateRef.current = { ...stateRef.current, ...next };
    setState(stateRef.current);
  }, []);

  const setPhone = useCallback(
    (raw: string, caret: number | null) => {
      const s = stateRef.current;
      patch({ digits: editedPhone(s.digits, raw, caret), phoneError: null });
    },
    [patch],
  );

  const sendCode = useCallback(
    async (from: "phone" | "code") => {
      const s = stateRef.current;
      if (!isValidPhone(s.digits) || s.sending) return;
      if (s.rateLimitedUntil && Date.now() < s.rateLimitedUntil) return;
      const gen = ++generation.current;
      clearWrongTimer();
      patch(
        from === "phone"
          ? { sending: true, phoneError: null, rateLimitedUntil: null }
          : { sending: true, codeError: null, rateLimitedUntil: null },
      );
      try {
        const res = await optionsRef.current.send(toE164(s.digits));
        if (gen !== generation.current) return;
        patch({
          step: "code",
          sending: false,
          code: "",
          codeState: "idle",
          attemptsLeft: MAX_ATTEMPTS,
          codeError: null,
          phoneError: null,
          expiresAt: Date.now() + res.expires_in * 1000,
          ttlSeconds: res.expires_in,
          phoneFocus: false,
        });
      } catch (error) {
        if (gen !== generation.current) return;
        const e = toApiError(error);
        const until = e.retryAfterSeconds ? Date.now() + e.retryAfterSeconds * 1000 : null;
        patch(
          from === "phone"
            ? { sending: false, phoneError: e.code, rateLimitedUntil: until }
            : { sending: false, codeError: e.code, rateLimitedUntil: until },
        );
      }
    },
    [patch],
  );

  const verifyCode = useCallback(
    async (code: string) => {
      const s = stateRef.current;
      const gen = generation.current;
      patch({ codeState: "checking", codeError: null });
      try {
        await optionsRef.current.verify(toE164(s.digits), code);
        if (gen !== generation.current) return;
        patch({ codeState: "ok" });
      } catch (error) {
        if (gen !== generation.current) return;
        const e = toApiError(error);
        if (e.code === "otp_invalid") {
          const left =
            typeof e.details.attempts_left === "number"
              ? e.details.attempts_left
              : Math.max(0, stateRef.current.attemptsLeft - 1);
          patch({ codeState: left > 0 ? "wrong" : "locked", attemptsLeft: left });
          if (left > 0) {
            wrongTimer.current = setTimeout(() => {
              wrongTimer.current = null;
              if (gen === generation.current) patch({ code: "", codeState: "idle" });
            }, WRONG_CODE_MS);
          }
        } else if (e.code === "otp_locked") {
          patch({ codeState: "locked", attemptsLeft: 0 });
        } else {
          patch({
            codeState: "idle",
            code: "",
            codeError: e.code,
            rateLimitedUntil: e.retryAfterSeconds ? Date.now() + e.retryAfterSeconds * 1000 : null,
          });
        }
      }
    },
    [patch],
  );

  const setCode = useCallback(
    (raw: string) => {
      const s = stateRef.current;
      if (s.step !== "code" || s.codeError === "no_account") return;
      if (s.codeState === "checking" || s.codeState === "ok" || s.codeState === "locked") return;
      clearWrongTimer();
      const code = cleanCode(raw);
      patch({ code, codeState: "idle", codeError: null });
      if (code.length === CODE_LENGTH) void verifyCode(code);
    },
    [patch, verifyCode],
  );

  const changeNumber = useCallback(() => {
    generation.current += 1;
    clearWrongTimer();
    patch({
      step: "phone",
      sending: false,
      code: "",
      codeState: "idle",
      codeError: null,
      phoneError: null,
      phoneFocus: true,
    });
  }, [patch]);

  const sendFromPhone = useCallback(() => sendCode("phone"), [sendCode]);
  const resend = useCallback(() => sendCode("code"), [sendCode]);

  const phoneValid = isValidPhone(state.digits);
  const e164 = phoneValid ? toE164(state.digits) : null;

  return useMemo(
    () => ({
      state,
      phoneValid,
      e164,
      setPhone,
      send: sendFromPhone,
      setCode,
      resend,
      changeNumber,
    }),
    [state, phoneValid, e164, setPhone, sendFromPhone, setCode, resend, changeNumber],
  );
}
