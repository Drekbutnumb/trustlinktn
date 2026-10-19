import { useEffect, useState, type ReactNode } from "react";
import { Animated, Platform, Pressable, View, type ViewStyle } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { Icon, Label, Text, type IconName, type TextProps } from "@/components/ui";
import type { Segment } from "@/lib/masked-text";
import { useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

export function useLoad<T>(
  load: (signal: AbortSignal) => Promise<T>,
  enabled = true,
  refreshKey = 0,
): T | null {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    load(controller.signal).then(setValue, () => undefined);
    return () => controller.abort();
  }, [enabled, load, refreshKey]);
  return enabled ? value : null;
}

export function Section({
  title,
  action,
  children,
  testID,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <View style={{ gap: 8 }} testID={testID}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 30 }}>
        <Label accessibilityRole="header">{title}</Label>
        <View style={{ flex: 1, height: 1, backgroundColor: t.colors.line2 }} />
        {action}
      </View>
      {children}
    </View>
  );
}

export function Masked({ segments, ...props }: { segments: Segment[] } & TextProps) {
  const t = useTheme();
  const tr = useTranslations("home.mask");
  return (
    <Text {...props}>
      {segments.map((s, i) =>
        s.kind === "text" ? (
          s.text
        ) : (
          <Text
            key={i}
            accessibilityLabel={tr(s.what)}
            style={{ backgroundColor: t.colors.mask, color: t.colors.mask }}
          >
            {" ".repeat(11)}
          </Text>
        ),
      )}
    </Text>
  );
}

export function Dot({ tone, size = 7 }: { tone: keyof ThemeColors; size?: number }) {
  const t = useTheme();
  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.colors[tone] }}
    />
  );
}

export function Flat({
  label,
  icon,
  iconEnd,
  onPress,
  strong = false,
  flip = false,
  testID,
  accessibilityLabel,
}: {
  label: string;
  icon?: IconName;
  iconEnd?: IconName;
  flip?: boolean;
  onPress: () => void;
  strong?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const t = useTheme();
  const tone = strong ? "text" : "muted";
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 44,
        paddingHorizontal: 10,
        borderRadius: t.radii.pill,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        backgroundColor: pressed ? t.colors.panel2 : "transparent",
      })}
    >
      {icon ? <Icon name={icon} size={15} tone={tone} strokeWidth={2.2} /> : null}
      <Text size={13} weight={700} tone={tone} numberOfLines={1}>
        {label}
      </Text>
      {iconEnd ? (
        <View style={flip ? { transform: [{ rotate: "180deg" }] } : undefined}>
          <Icon name={iconEnd} size={15} tone={tone} strokeWidth={2.4} />
        </View>
      ) : null}
    </Pressable>
  );
}

export function Ring({ rest, label, size = 44 }: { rest: number; label: string; size?: number }) {
  const t = useTheme();
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <View style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={t.colors.line}
            strokeWidth={3}
          />
          <Circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={t.colors.red}
            strokeWidth={3}
            strokeLinecap="round"
            strokeDasharray={`${(c * rest).toFixed(1)} ${c.toFixed(1)}`}
          />
        </Svg>
      </View>
      <Text face="mono" weight={700} size={11.5}>
        {label}
      </Text>
    </View>
  );
}

export function Rise({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const t = useTheme();
  const [v] = useState(() => new Animated.Value(t.reducedMotion ? 1 : 0));
  useEffect(() => {
    if (t.reducedMotion) return;
    Animated.timing(v, {
      toValue: 1,
      duration: t.durations.base,
      useNativeDriver: Platform.OS !== "web",
    }).start();
  }, [v, t.reducedMotion, t.durations.base]);
  return (
    <Animated.View
      style={[
        style,
        {
          opacity: v,
          transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}
