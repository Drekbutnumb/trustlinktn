"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";

import { Button, ErrorFallback } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { reportWebError } from "@/lib/report-error";
import { ROUTES } from "@/lib/routes";

export default function LocaleError({
  error,
  retry,
  reset,
}: {
  error: Error & { digest?: string };
  retry?: () => void;
  reset: () => void;
}) {
  const t = useTranslations("errors.generic");
  const tActions = useTranslations("common.actions");

  useEffect(() => {
    console.error(error);
    reportWebError("page_error", error);
  }, [error]);

  return (
    <main
      data-error-boundary=""
      className="flex flex-1 flex-col items-center justify-center px-4 py-16"
    >
      <ErrorFallback
        className="w-full max-w-md"
        size="lg"
        title={t("title")}
        text={t("text")}
        retryLabel={tActions("retry")}
        onRetry={retry ?? reset}
        error={error}
        referenceLabel={t("reference")}
        actions={
          <Button asChild variant="outline" size="lg">
            <Link href={ROUTES.landing}>{tActions("backHome")}</Link>
          </Button>
        }
      />
    </main>
  );
}
