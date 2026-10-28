"use client";

import { useCallback, useReducer, useState } from "react";

import {
  changeStaffPassword,
  confirmEmailCode,
  startEmailCode,
  toApiError,
  turnOffEmailCode,
} from "@/lib/api";

import { AccessScreen } from "./AccessScreen";
import type { PasswordChangeState } from "./PasswordCard";
import { codeFlowReducer, IDLE_FLOW } from "../../access-logic";
import { setStaffAccess, useStaffAccess } from "../../access-store";

const IDLE_PASSWORD: PasswordChangeState = { busy: false, error: null, done: false };

export function AccessContainer() {
  const { access, reload } = useStaffAccess(true);
  const [flow, dispatch] = useReducer(codeFlowReducer, IDLE_FLOW);
  const [password, setPassword] = useState<PasswordChangeState>(IDLE_PASSWORD);

  const failed = useCallback((failure: unknown) => {
    const { code, details } = toApiError(failure);
    dispatch({ type: "failed", code, details });
  }, []);

  const start = useCallback(async () => {
    dispatch({ type: "start" });
    try {
      const out = await startEmailCode();
      dispatch({ type: "sent", sentTo: out.sent_to, expiresIn: out.expires_in });
    } catch (failure) {
      failed(failure);
    }
  }, [failed]);

  const confirm = useCallback(
    async (code: string) => {
      dispatch({ type: "confirm" });
      try {
        setStaffAccess(await confirmEmailCode(code));
        dispatch({ type: "done" });
      } catch (failure) {
        failed(failure);
      }
    },
    [failed],
  );

  const turnOff = useCallback(
    async (pw: string) => {
      dispatch({ type: "submitPassword" });
      try {
        setStaffAccess(await turnOffEmailCode(pw));
        dispatch({ type: "done" });
      } catch (failure) {
        failed(failure);
      }
    },
    [failed],
  );

  const changePassword = useCallback(
    async (current: string, next: string) => {
      setPassword({ busy: true, error: null, done: false });
      try {
        await changeStaffPassword(current, next);
        setPassword({ busy: false, error: null, done: true });
        reload();
      } catch (failure) {
        setPassword({ busy: false, error: toApiError(failure).code, done: false });
      }
    },
    [reload],
  );

  return (
    <AccessScreen
      access={access}
      loadError={null}
      onRetry={reload}
      flow={flow}
      onStartCode={() => void start()}
      onConfirmCode={(c) => void confirm(c)}
      onTurnOff={() => dispatch({ type: "turnOff" })}
      onSubmitTurnOff={(p) => void turnOff(p)}
      onCancelCode={() => dispatch({ type: "cancel" })}
      password={password}
      onChangePassword={(c, n) => void changePassword(c, n)}
    />
  );
}
