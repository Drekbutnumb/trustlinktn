"use client";

import { useCallback, useEffect, useReducer } from "react";

import { useRouter } from "@/i18n";
import { getMe, staffSignIn, staffVerify, toApiError, useMe } from "@/lib/api";
import { safeNextPath } from "@/lib/auth/guard";
import { ROUTES } from "@/lib/routes";

import { ConsoleSignIn } from "./ConsoleSignIn";
import { setStaffAccess } from "../../access-store";
import { INITIAL_SIGN_IN, signInReducer } from "../../signin-logic";

function nextTarget(): string {
  const raw = new URLSearchParams(window.location.search).get("next");
  const safe = safeNextPath(raw);
  return safe === "/" ? ROUTES.moderation : safe;
}

export function SignInContainer() {
  const router = useRouter();
  const { me, isSignedIn } = useMe();
  const [state, dispatch] = useReducer(signInReducer, INITIAL_SIGN_IN);

  useEffect(() => {
    if (isSignedIn && (me?.role === "admin" || me?.role === "moderator")) {
      router.replace(nextTarget());
    }
  }, [isSignedIn, me?.role, router]);

  const fail = useCallback((failure: unknown) => {
    const { code, details, retryAfterSeconds } = toApiError(failure);
    dispatch({ type: "failed", code, details, retryAfterSeconds });
  }, []);

  const submitCredentials = useCallback(
    async (email: string, password: string) => {
      dispatch({ type: "submit" });
      try {
        await staffSignIn(email, password);
        setStaffAccess(null);
        await getMe().catch(() => null);
        router.replace(nextTarget());
      } catch (failure) {
        fail(failure);
      }
    },
    [fail, router],
  );

  const submitCode = useCallback(
    async (code: string) => {
      if (!state.challenge) return;
      dispatch({ type: "submit" });
      try {
        await staffVerify(state.challenge.token, code);
        setStaffAccess(null);
        await getMe().catch(() => null);
        router.replace(nextTarget());
      } catch (failure) {
        fail(failure);
      }
    },
    [fail, router, state.challenge],
  );

  return (
    <ConsoleSignIn
      state={state}
      onSubmitCredentials={(e, p) => void submitCredentials(e, p)}
      onSubmitCode={(c) => void submitCode(c)}
      onBack={() => dispatch({ type: "back" })}
      onEdit={() => dispatch({ type: "edit" })}
    />
  );
}
