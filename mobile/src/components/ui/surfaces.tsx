/**
 * Surfaces of the website's kit, on the phone: Card (panel, line border, top highlight), Chip,
 * OutlineChip, Badge, Divider, Avatar, Skeleton, EmptyState, ListRow. A pressable Card, Chip or
 * ListRow shrinks a little under the finger with a light tick (see `press.tsx`).
 */
import { useEffect, useState, type ReactNode } from "react";
import { Animated, View, type PressableProps, type ViewProps, type ViewStyle } from "react-native";

import { useTheme, type ThemeColors } from "@/theme";

import { tick } from "./haptics";
import { Icon, type IconName } from "./Icon";
import { ROW_PRESS_SCALE, ScalePressable } from "./press";
import { SurfaceProvider } from "./surface";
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
    <SurfaceProvider value="panel">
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
    </SurfaceProvider>
  );
  if (onPress) {
    return (
      <ScalePressable
        accessibilityRole="button"
        onPress={(e) => {
          tick();
          onPress(e);
        }}
        style={({ pressed }) => [
          base,
          pressed ? { borderColor: t.colors.lineHi } : null,
          style as ViewStyle,
        ]}
        {...(rest as PressableProps)}
      >
        {body}
      </ScalePressable>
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
  onPress,
  accessibilityLabel,
  testID,
}: {
  label: string;
  variant?: ChipVariant;
  icon?: IconName;
  size?: "sm" | "md";
  /** A chip that does something when tapped: it shrinks under the finger with a light tick. */
  onPress?: () => void;
  accessibilityLabel?: string;
  testID?: string;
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
  const box: ViewStyle = {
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
  };
  const inner = (
    <>
      {icon ? <Icon name={icon} size={size === "sm" ? 11 : 13} tone={l.fg} /> : null}
      <Text size={size === "sm" ? 10.5 : 12} weight={700} tone={l.fg} numberOfLines={1}>
        {label}
      </Text>
    </>
  );
  if (onPress) {
    // drawn 22-26 px high: the finger gets 44
    const slop = Math.max(0, Math.ceil((44 - (size === "sm" ? 18 : 24)) / 2));
    return (
      <ScalePressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        hitSlop={{ top: slop, bottom: slop }}
        onPress={() => {
          tick();
          onPress();
        }}
        style={({ pressed }) => [box, pressed ? { borderColor: c.text } : null]}
      >
        {inner}
      </ScalePressable>
    );
  }
  return (
    <View testID={testID} accessibilityLabel={accessibilityLabel} style={box}>
      {inner}
    </View>
  );
}

/* ---------------------------------------------------------------- OutlineChip */

const OUTLINE_SIZES = {
  sm: { h: 22, pad: 7, font: 11, icon: 11, dot: 6 },
  md: { h: 24, pad: 8, font: 11.5, icon: 12, dot: 6 },
  lg: { h: 26, pad: 9, font: 12, icon: 12, dot: 8 },
} as const;

export interface OutlineChipProps {
  label: string;
  /** The words' (and icon's) colour token. */
  tone?: keyof ThemeColors;
  /** The border's colour token. */
  border?: keyof ThemeColors;
  icon?: IconName;
  /** A dot before the words: in the words' colour (`true`) or in its own. */
  dot?: boolean | keyof ThemeColors;
  mono?: boolean;
  /** Small mono capitals. */
  caps?: boolean;
  /** A dashed border (something not settled yet). */
  dashed?: boolean;
  /** Fully round ends instead of the small radius. */
  round?: boolean;
  /** sm 22 px, md 24 px (the default), lg 26 px. */
  size?: keyof typeof OUTLINE_SIZES;
  testID?: string;
}

/** The website's quiet outlined chip (`.chip`, `.hm-chip`): a status, a type, a fact in a word. */
export function OutlineChip({
  label,
  tone = "muted",
  border = "line",
  icon,
  dot,
  mono = false,
  caps = false,
  dashed = false,
  round = false,
  size = "md",
  testID,
}: OutlineChipProps) {
  const t = useTheme();
  const s = OUTLINE_SIZES[size];
  return (
    <View
      testID={testID}
      style={{
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "flex-start",
        maxWidth: "100%",
        gap: 5,
        minHeight: s.h,
        paddingHorizontal: s.pad,
        borderRadius: round ? s.h / 2 : t.radii.xs,
        borderWidth: 1,
        borderStyle: dashed ? "dashed" : "solid",
        borderColor: t.colors[border],
      }}
    >
      {dot ? (
        <View
          style={{
            width: s.dot,
            height: s.dot,
            borderRadius: s.dot / 2,
            backgroundColor: t.colors[dot === true ? tone : dot],
          }}
        />
      ) : null}
      {icon ? <Icon name={icon} size={s.icon} tone={tone} strokeWidth={2.4} /> : null}
      <Text
        face={mono ? "mono" : "sans"}
        caps={caps}
        size={caps ? 10 : s.font}
        weight={700}
        tone={tone}
        numberOfLines={1}
        style={{ flexShrink: 1 }}
      >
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

/**
 * A person's or a store's initial on the avatar's dark ground: dark in both themes, as the
 * website's `--avatar-bg` (its light initial would vanish on a light panel).
 */
export function Avatar({ name, size = 36 }: { name: string; size?: number }) {
  const t = useTheme();
  const letter = (name.replace(/^@/, "").trim()[0] ?? "?").toUpperCase();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: t.radii.tile,
        backgroundColor: t.colors.screenPanel,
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

/**
 * A tappable row of a list (an account menu item, a dispute, an order): it shrinks a little under
 * the finger with a light tick.
 */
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
    <ScalePressable
      testID={testID}
      pressScale={ROW_PRESS_SCALE}
      accessibilityRole={onPress ? "button" : undefined}
      onPress={
        onPress
          ? () => {
              tick();
              onPress();
            }
          : undefined
      }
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
    </ScalePressable>
  );
}
