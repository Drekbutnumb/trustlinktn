// SYNCED FROM frontend/src/features/signup/components/profile/useEmailResend.ts by mobile/scripts/sync-shared.mjs.
// Do not edit here: change the website's file, then run `pnpm sync`.
"use client";

/**
 * "Renvoyer" of the buyer ending's e-mail box: `POST /auth/email/resend` (api map 4.0; signed
 * in right after sign-up). Errors come back as codes: `rate_limited`, `email_unavailable`,
 * `email_already_verified`, `no_email`, `network_error`.
 */
import { useCallback, useState } from "react";

import { api, toApiError, unwrap, type ApiClient } from "@/lib/api";

/** `POST /auth/email/resend` -> `{sent}`: a new confirmation link, older links stop working. */
export function resendEmailConfirmation(client: ApiClient = api): Promise<{ sent: boolean }> {
  return unwrap(client.POST("/api/v1/auth/email/resend", {}));
}

export type EmailResendStatus = "idle" | "sending" | "sent" | "failed";

export interface EmailResend {
  status: EmailResendStatus;
  /** The error code when `failed`. */
  error: string | null;
  resend: () => Promise<void>;
}

export function useEmailResend(client: ApiClient = api): EmailResend {
  const [status, setStatus] = useState<EmailResendStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const resend = useCallback(async () => {
    setStatus("sending");
    setError(null);
    try {
      const result = await resendEmailConfirmation(client);
      if (result.sent) {
        setStatus("sent");
      } else {
        setStatus("failed");
        setError("email_unavailable");
      }
    } catch (caught) {
      setStatus("failed");
      setError(toApiError(caught).code);
    }
  }, [client]);
  return { status, error, resend };
}
