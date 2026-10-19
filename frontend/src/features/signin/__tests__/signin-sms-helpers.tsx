import { render } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import type { ReactNode } from "react";

import { ApiError } from "@/lib/api";

import ar from "../../../../messages/ar.json";
import fr from "../../../../messages/fr.json";

export const PHONE = "+21622510101";

export function renderIn(ui: ReactNode, locale: "fr" | "ar" = "fr") {
  const messages = locale === "ar" ? ar : fr;
  return render(
    <NextIntlClientProvider locale={locale} messages={messages} timeZone="Africa/Tunis">
      <div dir={locale === "ar" ? "rtl" : "ltr"}>{ui}</div>
    </NextIntlClientProvider>,
  );
}

export function apiError(
  status: number,
  code: string,
  extra: { details?: Record<string, unknown>; retryAfterSeconds?: number } = {},
) {
  return new ApiError({
    status,
    code,
    message: code,
    details: extra.details ?? {},
    retryAfterSeconds: extra.retryAfterSeconds ?? null,
  });
}
