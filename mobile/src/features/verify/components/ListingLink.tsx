import { View } from "react-native";

import { Button, Icon, Text } from "@/components/ui";
import type { StoreLookup } from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { unresolvedWords, type UnresolvedWhy } from "../data";

export type ResolvedFrom = NonNullable<StoreLookup["resolved_from"]>;

export function ListingFrom({ from, seller }: { from: ResolvedFrom; seller: string }) {
  const t = useTranslations("verify.listing");
  const format = useFormatter();
  const date = format.dateTime(new Date(from.found_at), { day: "numeric", month: "long" });
  return (
    <View testID="report-listing" style={{ flexDirection: "row", gap: 8 }}>
      <View style={{ paddingTop: 3 }}>
        <Icon name="link" size={14} strokeWidth={2.2} tone="muted" />
      </View>
      <Text size={14} lineHeight={20} style={{ flex: 1 }}>
        <Text size={14} weight={700}>
          {t("from", { seller })}
        </Text>
        <Text size={13} tone="muted">
          {` · ${t("how", { platform: from.platform, date })}`}
        </Text>
      </Text>
    </View>
  );
}

export function LinkUnresolved({
  why,
  onPastePage,
  onSendShot,
}: {
  why: UnresolvedWhy | null;
  onPastePage: () => void;
  onSendShot: () => void;
}) {
  const t = useTranslations("verify");
  const theme = useTheme();
  const words = unresolvedWords(why);
  const text =
    words.text.key === "unresolved"
      ? t("unresolved")
      : t(words.text.key, { platform: words.text.platform });
  return (
    <View
      testID="verify-unresolved"
      accessibilityRole="alert"
      style={{
        flexDirection: "row",
        gap: 12,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: theme.colors.line,
        borderRadius: theme.radii.md,
        paddingHorizontal: 14,
        paddingVertical: 12,
      }}
    >
      <Icon name="link" size={16} tone="muted" strokeWidth={2.2} />
      <View style={{ flex: 1, gap: 6 }}>
        <Text weight={700} size={15} testID={`verify-unresolved-${words.reason}`}>
          {t(words.title)}
        </Text>
        <Text size={13.5} tone="muted" lineHeight={20}>
          {text}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 }}>
          <Button
            testID="verify-paste-page"
            label={t("pastePage")}
            icon="clipboard"
            variant="outline"
            size="md"
            onPress={onPastePage}
          />
          <Button
            testID="verify-send-shot"
            label={t("sendShot")}
            icon="picture"
            variant="subtle"
            size="md"
            onPress={onSendShot}
          />
        </View>
      </View>
    </View>
  );
}
