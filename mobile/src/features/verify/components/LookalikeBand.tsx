import { router, type Href } from "expo-router";
import { Linking, Pressable, View } from "react-native";

import { Icon, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { type Lookalike, lookalikeHref, lookalikeName } from "../web/lookalike";

export function LookalikeBand({ items }: { items: readonly Lookalike[] }) {
  const t = useTranslations("verify.lookalike");
  const theme = useTheme();
  if (items.length === 0) return null;
  return (
    <View
      testID="report-lookalike"
      accessibilityRole="summary"
      style={{
        flexDirection: "row",
        gap: 12,
        borderWidth: 1,
        borderColor: theme.colors.warnText,
        backgroundColor: theme.colors.warnBg,
        borderRadius: theme.radii.md,
        paddingHorizontal: 14,
        paddingVertical: 12,
      }}
    >
      <View style={{ paddingTop: 2 }}>
        <Icon name="copy" size={16} strokeWidth={2.2} tone="warnText" />
      </View>
      <View style={{ flex: 1, gap: 8 }}>
        {items.map((item) => {
          const { href, external } = lookalikeHref(item);
          const open = () => {
            if (external) void Linking.openURL(href);
            else router.push(href as Href);
          };
          return (
            <View key={`${item.platform}:${item.url}`} testID="lookalike-row" style={{ gap: 4 }}>
              <Text size={14.5} weight={700} lineHeight={20}>
                {t("notLinked", {
                  name: lookalikeName(item),
                  tag: t(item.verification_kind === "native" ? "tagHere" : "tag"),
                })}
              </Text>
              <Text size={14} tone="textSoft">
                {t("alike")}
              </Text>
              <Pressable
                accessibilityRole="link"
                testID="lookalike-see"
                onPress={open}
                hitSlop={8}
                style={{ alignSelf: "flex-start" }}
              >
                <Text size={14} weight={700}>
                  {`${t("see")} ›`}
                </Text>
              </Pressable>
            </View>
          );
        })}
        <Text size={13} tone="muted" lineHeight={19}>
          {t("why")}
        </Text>
      </View>
    </View>
  );
}
