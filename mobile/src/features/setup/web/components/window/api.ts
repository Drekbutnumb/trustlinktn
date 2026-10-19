import { api, unwrap, type components } from "@/lib/api";

export type EmailCodeResult = components["schemas"]["EmailVerifyOut"];

export function verifyEmailCode(code: string): Promise<EmailCodeResult> {
  return unwrap(api.POST("/api/v1/auth/email/verify-code", { body: { code } }));
}
