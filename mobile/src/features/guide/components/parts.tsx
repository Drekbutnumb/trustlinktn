import { useEffect, useState, type ReactNode } from "react";
import { Animated, Easing, Pressable, View, type ViewStyle } from "react-native";

import { Icon, tap, Text, type IconName } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import type { GuideStep } from "../web/data";

export type GuideButtonVariant = "primary" | "secondary" | "text";

export function GuideButton({
  label,
  onPress,
  variant = "primary",
  iconEnd,
  wide = false,
  small = false,
  disabled = false,
  testID,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  variant?: GuideButtonVariant;
  iconEnd?: IconName;
  wide?: boolean;
  small?: boolean;
  disabled?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const t = useTheme();
  const c = t.colors;
  const height = small ? 34 : 44;
  const fg = variant === "primary" ? c.onRed : variant === "text" ? c.muted : c.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      aria-disabled={disabled}
      disabled={disabled}
      testID={testID}
      hitSlop={small ? 5 : undefined}
      onPress={() => {
        if (variant === "primary") tap();
        onPress();
      }}
      style={({ pressed }): ViewStyle => ({
        height,
        minWidth: small ? undefined : 44,
        paddingHorizontal: small ? 12 : variant === "text" ? 10 : 18,
        borderRadius: t.radii.md,
        borderWidth: variant === "text" ? 0 : 1,
        borderColor: variant === "primary" ? c.red : c.lineHi,
        backgroundColor:
          variant === "primary"
            ? c.red
            : pressed && variant === "secondary"
              ? c.panel2
              : "transparent",
        opacity: disabled ? 0.5 : pressed && variant === "primary" ? 0.88 : 1,
        alignSelf: wide ? "stretch" : "auto",
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
      })}
    >
      {({ pressed }) => (
        <>
          <Text
            size={small ? 13 : 14.5}
            weight={700}
            numberOfLines={1}
            style={{ color: variant === "text" && pressed ? c.text : fg }}
          >
            {label}
          </Text>
          {iconEnd ? (
            <Icon name={iconEnd} size={small ? 13 : 15} strokeWidth={2.6} color={fg} />
          ) : null}
        </>
      )}
    </Pressable>
  );
}

export function GuideKicker({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <Text caps size={10.5} weight={600} tone="faint" testID={testID}>
      {children}
    </Text>
  );
}

export function Segments({ total, done }: { total: number; done: number }) {
  const t = useTheme();
  return (
    <View
      style={{ flexDirection: "row", gap: 4 }}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      {Array.from({ length: total }, (_, i) => (
        <View
          key={i}
          style={{
            flex: 1,
            height: 3,
            borderRadius: t.radii.bar,
            backgroundColor: i < done ? t.colors.text : t.colors.line,
          }}
        />
      ))}
    </View>
  );
}

export function StepList({
  steps,
  label,
  animate,
}: {
  steps: readonly GuideStep[];
  label: string;
  animate: boolean;
}) {
  const t = useTranslations("guide.steps");
  const theme = useTheme();
  return (
    <View style={{ gap: 10 }}>
      <GuideKicker>{label}</GuideKicker>
      <View
        testID="guide-step-list"
        accessibilityRole="list"
        style={{ borderTopWidth: 1, borderTopColor: theme.colors.line2 }}
      >
        {steps.map((s, i) => (
          <Row key={s.key} index={i} animate={animate && !theme.reducedMotion}>
            <Text face="mono" size={11.5} weight={600} tone="faint" style={{ width: 22 }}>
              {String(i + 1).padStart(2, "0")}
            </Text>
            <Text size={14.5} weight={600} style={{ flex: 1 }} numberOfLines={2}>
              {t(`${s.key}.title` as "check.title")}
            </Text>
          </Row>
        ))}
      </View>
    </View>
  );
}

function Row({
  index,
  animate,
  children,
}: {
  index: number;
  animate: boolean;
  children: ReactNode;
}) {
  const theme = useTheme();
  const [shown] = useState(() => new Animated.Value(animate ? 0 : 1));
  useEffect(() => {
    if (!animate) {
      shown.setValue(1);
      return;
    }
    shown.setValue(0);
    const anim = Animated.timing(shown, {
      toValue: 1,
      duration: 360,
      delay: index * 45 + 120,
      easing: Easing.bezier(...theme.easings.out),
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [animate, index, shown, theme.easings.out]);
  return (
    <Animated.View
      accessibilityRole="none"
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 44,
        paddingVertical: 9,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.line2,
        opacity: shown,
        transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}
