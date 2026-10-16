/**
 * Surfaces of the website's kit, on the phone: Card (panel, line border, top highlight), Chip,
 * Badge, Divider, Avatar, Skeleton, EmptyState, ListRow.
 */
import { useEffect, useState, type ReactNode } from "react";
import {
  Animated,
  Pressable,
  View,
  type PressableProps,
  type ViewProps,
  type ViewStyle,
} from "react-native";

import { useTheme, type ThemeColors } from "@/theme";

import { Icon, type IconName } from "./Icon";
import { Text } from "./Text";

/* ---------------------------------------------------------------- Card */

export interface CardProps extends ViewProps {
  padded?: boolean;
  /** A left accent bar in a colour token (an urgent card: `red`). */
  accent?: keyof ThemeColors;
  /** Pressable card (a list item that opens something). */
  onPress?: PressableProps["onPress"];
}

export function Card({ padded = true, accent, onPress, style, children, ...rest }: CardProps) {
  const t = useTheme();
  const base: ViewStyle = {
    backgroundColor: t.colors.panel,
    borderColor: t.colors.line,
    borderWidth: 1,
    borderRadius: t.radii.lg,
    padding: padded ? 14 : 0,
    overflow: "hidden",
    ...(accent ? { borderStartWidth: 3, borderStartColor: t.colors[accent] } : null),
  };
  const body = (
    <>
      <View
        pointerEvents="none"
        style={{
          position: "absolute",
          top: 0,
          start: 14,
          end: 14,
          height: 1,
          backgroundColor: t.colors.hi,
          opacity: 0.6,
        }}
      />
      {children}
    </>
  );
  if (onPress) {
    return (
      <Pressable
        accessibilityRole="button"
        onPress={onPress}
        style={({ pressed }) => [
          base,
          pressed ? { borderColor: t.colors.lineHi } : null,
          style as ViewStyle,
        ]}
        {...(rest as PressableProps)}
      >
        {body}
      </Pressable>
    );
  }
  return (
    <View style={[base, style]} {...rest}>
      {body}
    </View>
  );
}

/* ---------------------------------------------------------------- Chip */

/** The website's chip variants (frontend/src/components/ui/chip.tsx). */
export type ChipVariant = "neutral" | "strong" | "red" | "accent" | "green" | "warn" | "faint";

export function Chip({
  label,
  variant = "neutral",
  icon,
  size = "md",
}: {
  label: string;
  variant?: ChipVariant;
  icon?: IconName;
  size?: "sm" | "md";
}) {
  const t = useTheme();
  const c = t.colors;
  const looks: Record<ChipVariant, { bg: string; border: string; fg: keyof ThemeColors }> = {
    neutral: { bg: c.panel2, border: c.lineHi, fg: "muted" },
    strong: { bg: c.panel2, border: c.lineHi, fg: "text" },
    red: { bg: c.red, border: c.red, fg: "onRed" },
    accent: { bg: c.accBg, border: c.accLine, fg: "redText" },
    green: { bg: c.greenBg, border: c.greenBg, fg: "green" },
    warn: { bg: c.warnBg, border: c.warnBg, fg: "warnText" },
    faint: { bg: c.tierNone, border: c.tierNone, fg: "bg" },
  };
  const l = looks[variant];
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "flex-start",
        gap: 4,
        borderWidth: 1,
        borderColor: l.border,
        backgroundColor: l.bg,
        borderRadius: size === "sm" ? t.radii.xs : t.radii.sm,
        paddingHorizontal: size === "sm" ? 7 : 9,
        paddingVertical: size === "sm" ? 2 : 4,
      }}
    >
      {icon ? <Icon name={icon} size={size === "sm" ? 11 : 13} tone={l.fg} /> : null}
      <Text size={size === "sm" ? 10.5 : 12} weight={700} tone={l.fg} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/* ---------------------------------------------------------------- Badge */

/** A count on a tab or a row: red when it asks for action now. */
export function Badge({ count, hot = false }: { count: number; hot?: boolean }) {
  const t = useTheme();
  if (!count) return null;
  return (
    <View
      style={{
        minWidth: 18,
        height: 18,
        paddingHorizontal: 5,
        borderRadius: 9,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: hot ? t.colors.red : t.colors.panel2,
      }}
    >
      <Text face="mono" weight={700} size={10.5} tone={hot ? "onRed" : "text"} lineHeight={14}>
        {count > 99 ? "99+" : String(count)}
      </Text>
    </View>
  );
}

/* ---------------------------------------------------------------- Divider */

export function Divider({ inset = 0 }: { inset?: number }) {
  const t = useTheme();
  return <View style={{ height: 1, backgroundColor: t.colors.line2, marginStart: inset }} />;
}

/* ---------------------------------------------------------------- Avatar */

/** A person's or a store's initial on the avatar gradient's base colour. */
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const t = useTheme();
  const letter = (name.replace(/^@/, "").trim()[0] ?? "?").toUpperCase();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: t.radii.tile,
        backgroundColor: t.colors.panel2,
        borderWidth: 1,
        borderColor: t.colors.lineHi,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Text face="display" weight={700} size={size * 0.42} tone="avatarText">
        {letter}
      </Text>
    </View>
  );
}

/* ---------------------------------------------------------------- Skeleton */

/** A placeholder while loading; it pulses unless the reader asked for less motion. */
export function Skeleton({
  height = 16,
  width = "100%",
  radius,
}: {
  height?: number;
  width?: ViewStyle["width"];
  radius?: number;
}) {
  const t = useTheme();
  const [pulse] = useState(() => new Animated.Value(0.55));
  useEffect(() => {
    if (t.reducedMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: t.durations.slow, useNativeDriver: true }),
        Animated.timing(pulse, {
          toValue: 0.55,
          duration: t.durations.slow,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse, t.reducedMotion, t.durations.slow]);
  return (
    <Animated.View
      style={{
        height,
        width,
        borderRadius: radius ?? t.radii.sm,
        backgroundColor: t.colors.panel2,
        opacity: pulse,
      }}
    />
  );
}

/* ---------------------------------------------------------------- EmptyState */

export function EmptyState({
  icon = "info",
  title,
  text,
  action,
}: {
  icon?: IconName;
  title: string;
  text?: string;
  action?: ReactNode;
}) {
  const t = useTheme();
  return (
    <View style={{ alignItems: "center", paddingVertical: 32, paddingHorizontal: 20, gap: 10 }}>
      <View
        style={{
          width: 48,
          height: 48,
          borderRadius: t.radii.tile,
          borderWidth: 1,
          borderColor: t.colors.line,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name={icon} size={22} tone="muted" />
      </View>
      <Text face="display" weight={700} size={17} align="center">
        {title}
      </Text>
      {text ? (
        <Text tone="muted" size={14} align="center">
          {text}
        </Text>
      ) : null}
      {action}
    </View>
  );
}

/* ---------------------------------------------------------------- ListRow */

export interface ListRowProps {
  title: string;
  subtitle?: string;
  icon?: IconName;
  /** Something on the end side (a chip, a badge, a time). */
  end?: ReactNode;
  onPress?: () => void;
  chevron?: boolean;
  testID?: string;
}

/** A tappable row of a list (an account menu item, a dispute, an order). */
export function ListRow({
  title,
  subtitle,
  icon,
  end,
  onPress,
  chevron = !!onPress,
  testID,
}: ListRowProps) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole={onPress ? "button" : undefined}
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 52,
        paddingVertical: 10,
        paddingHorizontal: 14,
        backgroundColor: pressed ? t.colors.panel2 : "transparent",
      })}
    >
      {icon ? <Icon name={icon} size={18} tone="muted" /> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={600} size={15} numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text tone="muted" size={13} numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {end}
      {chevron ? <Icon name="chevronRight" size={16} tone="faint" /> : null}
    </Pressable>
  );
}
