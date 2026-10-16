import { router, type Href } from "expo-router";
import { View } from "react-native";

import { Icon, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { settingsHref } from "@/lib/routes";
import { useTheme } from "@/theme";

import { viewerLook } from "../data";
import { KEPT_FACTS, WHO_SEES, type Viewer } from "../web/data";
import { FactList, InfoPage, InfoSection, TextLink } from "./parts";

/**
 * "Confidentialité" (`/privacy`, website `info/components/PrivacyScreen.tsx`): who sees what, as the
 * hard rules say it: the originals, the masked copies, a member's number, the buyer report, a
 * buyer's record, a store's facts record, the conversations; how it is kept; where to export or
 * delete one's data.
 */
export function PrivacyScreen() {
  const t = useTranslations("info.privacy");
  const theme = useTheme();
  const sections = [
    { id: "privacy-who", label: t("whoK") },
    { id: "privacy-kept", label: t("keptK") },
    { id: "privacy-data", label: t("dataK") },
  ];
  return (
    <InfoPage page="privacy" title={t("title")} lead={t("lead")} sections={sections}>
      <InfoSection id="privacy-who" kicker={t("whoKicker")} title={t("whoK")}>
        <View style={{ marginTop: 8 }} testID="privacy-rows">
          {WHO_SEES.map((row, i) => (
            <View
              key={row.key}
              testID={`privacy-row-${row.key}`}
              style={{
                flexDirection: "row",
                gap: 12,
                paddingVertical: 12,
                borderTopWidth: i ? 1 : 0,
                borderTopColor: theme.colors.line2,
              }}
            >
              <View style={{ paddingTop: 2 }}>
                <Icon name={row.icon} size={16} tone="muted" />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 6 }}>
                <Text size={14.5} weight={700}>
                  {t(`rows.${row.key}.k`)}
                </Text>
                <View
                  accessibilityLabel={t("whoAria")}
                  style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}
                >
                  {row.who.map((v) => (
                    <ViewerChip key={v} viewer={v} label={t(`who.${v}`)} />
                  ))}
                </View>
                <Text size={13.5} tone="textSoft" lineHeight={20}>
                  {t(`rows.${row.key}.v`)}
                </Text>
              </View>
            </View>
          ))}
        </View>
      </InfoSection>

      <InfoSection id="privacy-kept" kicker={t("keptKicker")} title={t("keptK")}>
        <FactList icon="lock" items={KEPT_FACTS.map((k) => ({ key: k, text: t(`kept.${k}`) }))} />
      </InfoSection>

      <InfoSection id="privacy-data" kicker={t("dataKicker")} title={t("dataK")}>
        <Text size={14} tone="textSoft" lineHeight={21} style={{ marginTop: 6 }}>
          {t("data.text")}
        </Text>
        <TextLink
          testID="privacy-data-link"
          label={t("data.link")}
          onPress={() => router.push(settingsHref("privacy") as Href)}
        />
      </InfoSection>

      <Text size={12.5} tone="muted" lineHeight={19}>
        {t("rule")}
      </Text>
    </InfoPage>
  );
}

/** Who sees it: "Personne" is the one dashed chip, "Tout le monde" the one filled. */
function ViewerChip({ viewer, label }: { viewer: Viewer; label: string }) {
  const theme = useTheme();
  const look = viewerLook(viewer);
  return (
    <View
      style={{
        height: 24,
        justifyContent: "center",
        paddingHorizontal: 8,
        borderRadius: theme.radii.lg,
        borderWidth: 1,
        borderStyle: look.dashed ? "dashed" : "solid",
        borderColor: theme.colors[look.border],
        backgroundColor: look.fill ? theme.colors[look.fill] : "transparent",
      }}
    >
      <Text size={11.5} weight={700} tone={look.text} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}
