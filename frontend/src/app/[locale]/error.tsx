"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";

import { Button, ErrorFallback } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { ROUTES } from "@/lib/routes";

/**
 * Route-level error boundary for everything under the locale layout (page, nested
 * layouts, loading, not-found). Runs inside the providers, so the copy comes from
 * the messages (`errors.generic`, `common.actions`). `retry()` re-fetches and
 * re-renders the failed segment.
 */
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
    // Development aid; production errors from the server are opaque (digest only).
    console.error(error);
  }, [error]);

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-4 py-16">
      <ErrorFallback
        className="w-full max-w-md"
        size="lg"
        title={t("title")}
        text={t("text")}
        retryLabel={tActions("retry")}
        onRetry={retry ?? reset}
        error={error}
        actions={
          <Button asChild variant="outline" size="lg">
            <Link href={ROUTES.landing}>{tActions("backHome")}</Link>
          </Button>
        }
      />
    </main>
  );
}
