/**
 * The password's live check (website profile/PasswordPanel.tsx): open while the password field
 * has the focus or while a rule still fails: strength word + bar (width = the score, red ->
 * amber -> green) and the three rules, red with a cross until met, then green with a check. Once
 * the focus left and every rule passes it folds into one green line, "Mot de passe solide".
 */
import { useEffect, useState } from "react";
import { Animated, Easing, View } from "react-native";

import { Icon, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme, type Theme, type ThemeColors } from "@/theme";

import { PASSWORD_MIN, type PasswordCheck, type PasswordLevel } from "../rules";

/** Colour of the level word (drawing pwLevelColor). */
const LEVEL_TONE: Record<PasswordLevel, keyof ThemeColors> = {
  empty: "faint",
  too_short: "redText",
  refused: "redText",
  medium: "warnText",
  strong: "green",
  very_strong: "green",
};

/** The bar's colour (the website's gradients end on these). */
function barColor(t: Theme, level: PasswordLevel): string {
  switch (level) {
    case "too_short":
    case "refused":
      return t.colors.red;
    case "medium":
      return t.colors.amber;
    case "strong":
    case "very_strong":
      return t.colors.mint;
    default:
      return t.colors.line;
  }
}

export function PasswordPanel({
  check,
  hasPassword,
}: {
  check: PasswordCheck;
  hasPassword: boolean;
}) {
  const t = useTranslations("signup.profile.password");
  const th = useTheme();
  const width = useState(() => new Animated.Value(check.score))[0];
  useEffect(() => {
    if (th.reducedMotion) {
      width.setValue(check.score);
      return;
    }
    Animated.timing(width, {
      toValue: check.score,
      duration: 450,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    }).start();
  }, [check.score, width, th.reducedMotion]);

  const frame = !hasPassword ? th.colors.line2 : check.allOk ? th.colors.okLine : th.colors.accLine;
  return (
    <View
      testID="password-panel"
      style={{
        gap: 12,
        paddingHorizontal: 16,
        paddingVertical: 14,
        borderRadius: th.radii.tile,
        borderWidth: 1,
        borderColor: frame,
        backgroundColor: th.colors.input,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
        }}
      >
        <Text size={13} weight={700}>
          {t("strength")}
        </Text>
        <Text
          face="mono"
          size={12.5}
          weight={700}
          tone={LEVEL_TONE[check.level]}
          testID="password-level"
        >
          {t(`levels.${check.level}`)}
        </Text>
      </View>
      <View
        style={{ height: 8, borderRadius: 4, backgroundColor: th.colors.line2, overflow: "hidden" }}
      >
        <Animated.View
          style={{
            height: 8,
            borderRadius: 4,
            backgroundColor: barColor(th, check.level),
            width: width.interpolate({ inputRange: [0, 100], outputRange: ["0%", "100%"] }),
          }}
        />
      </View>
      <View style={{ gap: 7 }}>
        {check.rules.map((rule) => (
          <View
            key={rule.id}
            testID={`password-rule-${rule.id}`}
            accessibilityLabel={`${rule.id === "length" ? t("rules.length", { min: PASSWORD_MIN }) : t(`rules.${rule.id}`)} (${rule.ok ? t("rules.met") : t("rules.unmet")})`}
            style={{ flexDirection: "row", alignItems: "center", gap: 10 }}
          >
            <View
              style={{
                width: 20,
                height: 20,
                borderRadius: 10,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: rule.ok ? th.colors.green : th.colors.accBg,
              }}
            >
              {rule.ok ? (
                <Icon name="check" size={11} strokeWidth={3.6} tone="bg" />
              ) : (
                <Icon name="close" size={10} strokeWidth={3.6} tone="redText" />
              )}
            </View>
            <Text size={13} weight={600} tone={rule.ok ? "green" : "redText"} style={{ flex: 1 }}>
              {rule.id === "length"
                ? t("rules.length", { min: PASSWORD_MIN })
                : t(`rules.${rule.id}`)}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** The folded state: every rule passes and the focus left the password field. */
export function PasswordCompact({ level }: { level: PasswordLevel }) {
  const t = useTranslations("signup.profile.password");
  const th = useTheme();
  return (
    <View testID="password-compact" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
      <View
        style={{
          width: 18,
          height: 18,
          borderRadius: 9,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: th.colors.green,
        }}
      >
        <Icon name="check" size={10} strokeWidth={3.6} tone="bg" />
      </View>
      <Text size={13} weight={700} tone="green">
        {t("compact", { level })}
      </Text>
    </View>
  );
}
