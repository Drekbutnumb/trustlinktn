/**
 * Small pieces the home's parts share (the website's `home.module.css` classes, on the phone):
 * a section with its mono label and rule, masked text, a pill, a dot, the countdown ring, a flat
 * button, a small outlined chip, the shared "load once" hook and a card's entrance.
 */
import * as Haptics from "expo-haptics";
import { useEffect, useState, type ReactNode } from "react";
import { Animated, Platform, Pressable, View, type ViewStyle } from "react-native";
import Svg, { Circle } from "react-native-svg";

import { Icon, Label, Text, type IconName, type TextProps } from "@/components/ui";
import type { Segment } from "@/lib/masked-text";
import { useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

/* ---------------------------------------------------------------- data */

/**
 * Load once when `enabled` (signed-in parts wait for the session), again when `refreshKey`
 * changes (pull to refresh). Signed out, the value is forgotten.
 */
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

/** A light tap under the finger (never in the browser preview). */
export function tap(kind: "light" | "select" = "light") {
  if (Platform.OS === "web") return;
  void (kind === "select"
    ? Haptics.selectionAsync()
    : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light));
}

/* ---------------------------------------------------------------- section */

/** A side part of the website, as a section of the phone's column: its label, a rule, an action. */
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

/* ---------------------------------------------------------------- masked text */

/** Text with masked parts: a bar the public never sees through ("Numéro masqué"). */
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

/* ---------------------------------------------------------------- pill, chip, dot */

/** A filter pill (the website's `.pill`): filled with the text colour when pressed. */
export function Pill({
  label,
  on,
  onPress,
  count,
  testID,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  count?: number;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={() => {
        tap("select");
        onPress();
      }}
      hitSlop={{ top: 5, bottom: 5 }}
      style={({ pressed }) => ({
        height: 34,
        paddingHorizontal: 13,
        borderRadius: t.radii.lg,
        borderWidth: 1,
        borderColor: on ? t.colors.text : t.colors.line,
        backgroundColor: on ? t.colors.text : pressed ? t.colors.panel2 : "transparent",
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
      })}
    >
      <Text size={13} weight={700} tone={on ? "bg" : "text"} numberOfLines={1}>
        {label}
      </Text>
      {count !== undefined ? (
        <Text face="mono" size={11.5} tone={on ? "bg" : "muted"}>
          {count}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** The website's small outlined chip (`.chip`): a type, an amount, a category. */
export function OutlineChip({
  label,
  tone = "muted",
  border = "line",
  icon,
  mono = false,
  dashed = false,
}: {
  label: string;
  tone?: keyof ThemeColors;
  border?: keyof ThemeColors;
  icon?: IconName;
  mono?: boolean;
  dashed?: boolean;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "flex-start",
        gap: 5,
        height: 24,
        paddingHorizontal: 8,
        borderRadius: t.radii.xs,
        borderWidth: 1,
        borderStyle: dashed ? "dashed" : "solid",
        borderColor: t.colors[border],
      }}
    >
      {icon ? <Icon name={icon} size={12} tone={tone} strokeWidth={2.4} /> : null}
      <Text face={mono ? "mono" : "sans"} size={11.5} weight={700} tone={tone} numberOfLines={1}>
        {label}
      </Text>
    </View>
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

/* ---------------------------------------------------------------- flat button */

/** The website's `.flat` button: no border, muted, a tap target of 44 px. */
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
  /** Turn the end icon upside down (a chevron that says "close"). */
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

/* ---------------------------------------------------------------- ring */

/** The ring that empties with the time left; the days in the middle (À vous). */
export function Ring({ rest, label, size = 44 }: { rest: number; label: string; size?: number }) {
  const t = useTheme();
  const r = size / 2 - 5;
  const c = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: "center", justifyContent: "center" }}>
      <View style={{ position: "absolute", transform: [{ rotate: "-90deg" }] }}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <Circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={t.colors.line} strokeWidth={3} />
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

/* ---------------------------------------------------------------- entrance */

/** A card's entrance (the website's `card-in`): a short rise, none with reduced motion. */
export function Rise({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const t = useTheme();
  const [v] = useState(() => new Animated.Value(t.reducedMotion ? 1 : 0));
  useEffect(() => {
    if (t.reducedMotion) return;
    Animated.timing(v, { toValue: 1, duration: t.durations.base, useNativeDriver: Platform.OS !== "web" }).start();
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
