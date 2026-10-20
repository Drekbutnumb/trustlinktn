import { Button, EmptyState } from "@/components/ui";
import { toApiError } from "@/lib/api/errors";
import { useTranslations } from "@/lib/i18n";

export function isTransient(error: unknown): boolean {
  const e = toApiError(error);
  return e.isNetworkError || e.isRateLimited || e.status === 0 || e.status >= 500;
}

export function useLoadWords(error: unknown) {
  const t = useTranslations("errors");
  const actions = useTranslations("common.actions");
  const e = error ? toApiError(error) : null;
  return {
    title: t("generic.title"),
    text: e?.isRateLimited
      ? t("codes.rate_limited")
      : e?.isNetworkError || e?.status === 0
        ? t("network")
        : t("generic.text"),
    retry: actions("retry"),
  };
}

export function LoadFailure({
  error,
  onRetry,
  testID = "load-failure",
}: {
  error: unknown;
  onRetry: () => void;
  testID?: string;
}) {
  const words = useLoadWords(error);
  return (
    <EmptyState
      icon="alert"
      title={words.title}
      text={words.text}
      action={<Button label={words.retry} variant="secondary" onPress={onRetry} testID={testID} />}
    />
  );
}
