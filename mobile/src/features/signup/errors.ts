/**
 * Which `signup.errors.<code>` text the profile pages and the endings show: the website's list
 * (frontend/src/features/signup/components/profile/errors.ts, not shareable as is: it reads
 * next-intl). Any other code falls back to `unknown`, so a new backend code never prints a raw
 * key. The step errors (phone, code) use the shared `stepErrorKey` (web/components/steps/errors.ts).
 */
import { useCallback } from "react";

import { useTranslations } from "@/lib/i18n";

import { profileErrorKey } from "./errorCodes";
import { stepErrorKey } from "./web/components/steps/errors";

export { isProfileErrorCode, profileErrorKey, PROFILE_ERROR_CODES } from "./errorCodes";

/** `code -> text` of a profile field or an ending, in the app's language. */
export function useErrorText(): (code: string) => string {
  const t = useTranslations("signup.errors");
  return useCallback((code: string) => t(profileErrorKey(code)), [t]);
}

/** `code -> text` of a step error (phone, code, a general error of the current page). */
export function useStepErrorText(): (code: string) => string {
  const t = useTranslations("signup.errors");
  return useCallback((code: string) => t(stepErrorKey(code)), [t]);
}
