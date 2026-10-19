"use client";

import { useCallback, useState } from "react";

import { api, toApiError, unwrap, type ApiClient } from "@/lib/api";

export function resendEmailConfirmation(client: ApiClient = api): Promise<{ sent: boolean }> {
  return unwrap(client.POST("/api/v1/auth/email/resend", {}));
}

export type EmailResendStatus = "idle" | "sending" | "sent" | "failed";

export interface EmailResend {
  status: EmailResendStatus;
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
