import { router, type Href } from "expo-router";
import { Pressable, View } from "react-native";

import { Button, Icon, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { tabHref } from "../logic";
import { TOUR } from "../shell/dashboard/data";

/**
 * "Visite guidée" (drawing dashboard-desktop): a card at the bottom, one step per tab, in the
 * website's order. Each step opens its tab with `?tour=<step>`; closing it leaves the tab as it is.
 */
export function Tour({
  step,
  tint,
  bottom,
}: {
  step: number;
  tint: keyof ThemeColors;
  bottom: number;
}) {
  const t = useTranslations("shell.dashboard.tour");
  const theme = useTheme();
  const last = step === TOUR.length - 1;
  const go = (i: number) => router.replace(`${tabHref(TOUR[i]!)}?tour=${i}` as Href);
  const id = TOUR[step]!;
  return (
    <View
      accessibilityRole="summary"
      accessibilityLabel={t("open")}
      testID="dashboard-tour"
      style={{
        position: "absolute",
        start: 12,
        end: 12,
        bottom,
        padding: 16,
        gap: 6,
        borderRadius: theme.radii.xl,
        borderWidth: 1,
        borderColor: theme.colors.lineHi,
        borderStartWidth: 3,
        borderStartColor: theme.colors[tint],
        backgroundColor: theme.colors.paper,
        boxShadow: theme.shadows.lg,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <Text caps size={10.5} tone={tint} style={{ flex: 1 }}>
          {t("k", { n: step + 1, total: TOUR.length })}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("close")}
          onPress={() => router.setParams({ tour: undefined })}
          hitSlop={10}
          testID="dashboard-tour-close"
          style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center" }}
        >
          <Icon name="close" size={15} tone="muted" />
        </Pressable>
      </View>
      <Text face="display" weight={700} size={19}>
        {t(`steps.${id}.title` as "steps.today.title")}
      </Text>
      <Text tone="muted" size={13.5}>
        {t(`steps.${id}.text` as "steps.today.text")}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 6 }}>
        <View
          style={{ flexDirection: "row", gap: 4 }}
          importantForAccessibility="no-hide-descendants"
        >
          {TOUR.map((x, i) => (
            <View
              key={x}
              style={{
                height: 6,
                width: i === step ? 18 : 6,
                borderRadius: theme.radii.bar,
                backgroundColor: i === step ? theme.colors[tint] : theme.colors.lineHi,
              }}
            />
          ))}
        </View>
        <View style={{ flex: 1 }} />
        <Button
          label={t("prev")}
          variant="outline"
          size="sm"
          disabled={step === 0}
          onPress={() => go(step - 1)}
        />
        <Button
          label={last ? t("end") : t("next")}
          size="sm"
          testID="dashboard-tour-next"
          onPress={() => (last ? router.replace("/dashboard" as Href) : go(step + 1))}
        />
      </View>
    </View>
  );
}
