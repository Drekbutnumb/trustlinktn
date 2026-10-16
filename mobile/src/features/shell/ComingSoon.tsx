import { EmptyState, Screen } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";

/** A screen still being built (never shipped: each one is replaced by its feature). */
export function ComingSoon({ title }: { title?: string }) {
  const t = useTranslations("app.soon");
  return (
    <Screen title={title}>
      <EmptyState icon="clock" title={t("title")} text={t("text")} />
    </Screen>
  );
}
