import { useCallback } from "react";

import { useTranslations } from "@/lib/i18n";

import { profileErrorKey } from "./errorCodes";
import { stepErrorKey } from "./web/components/steps/errors";

export { isProfileErrorCode, profileErrorKey, PROFILE_ERROR_CODES } from "./errorCodes";

export function useErrorText(): (code: string) => string {
  const t = useTranslations("signup.errors");
  return useCallback((code: string) => t(profileErrorKey(code)), [t]);
}

export function useStepErrorText(): (code: string) => string {
  const t = useTranslations("signup.errors");
  return useCallback((code: string) => t(stepErrorKey(code)), [t]);
}
