import { EmptyState, Screen } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";

export function ComingSoon({ title }: { title?: string }) {
  const t = useTranslations("app.soon");
  return (
    <Screen title={title}>
      <EmptyState icon="clock" title={t("title")} text={t("text")} />
    </Screen>
  );
}
