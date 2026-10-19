"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { toApiError } from "@/lib/api";

import { cleanCode, CODE_LENGTH, editedPhone, isValidPhone, toE164 } from "./phone";
import type { CodeState } from "./types";

const MAX_ATTEMPTS = 5;
export const WRONG_CODE_MS = 1300;

export interface ChallengeState {
  step: "phone" | "code";
  digits: string;
  sending: boolean;
  phoneError: string | null;
  code: string;
  codeState: CodeState;
  attemptsLeft: number;
  codeError: string | null;
  expiresAt: number | null;
  ttlSeconds: number | null;
  rateLimitedUntil: number | null;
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
  send: (e164: string) => Promise<{ expires_in: number }>;
  verify: (e164: string, code: string) => Promise<void>;
}

export interface CodeChallenge {
  state: ChallengeState;
  phoneValid: boolean;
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
