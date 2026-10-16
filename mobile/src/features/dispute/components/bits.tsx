/**
 * The dispute page's small pieces (the website's `dispute.module.css` classes, on the phone): the
 * mono kicker, the fading rule, the small chip, the facts grid, the status chip, the thread's rail,
 * and masked text.
 */
import { type ReactNode } from "react";
import { Pressable, Text as RNText, View, type ViewStyle } from "react-native";

import { Icon, Text, type IconName } from "@/components/ui";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { STATUS_TOKEN } from "../data";
import type { Segment, StatusKey } from "../web/types";

type Tone = keyof ThemeColors;

/** The mono kicker ("PREUVES · P1 À P4", "À VOUS"). */
export function K({ children, tone = "faint" }: { children: ReactNode; tone?: Tone }) {
  return (
    <Text face="mono" weight={600} size={10.5} tone={tone} style={{ letterSpacing: 1.2 }}>
      {children}
    </Text>
  );
}

/** The fading line after a kicker (`.rule`). */
export function Fade() {
  const t = useTheme();
  return <View style={{ flex: 1, height: 1, backgroundColor: t.colors.line, opacity: 0.6 }} />;
}

/** A thin vertical separator (`.vr`). */
export function Vr({ height = 14 }: { height?: number }) {
  const t = useTheme();
  return <View style={{ width: 1, height, backgroundColor: t.colors.line }} />;
}

/** The quiet bordered chip of the page (`.chip`). */
export function SmallChip({ label, tone = "muted", border }: { label: string; tone?: Tone; border?: Tone }) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        height: 21,
        paddingHorizontal: 7,
        borderRadius: t.radii.xs,
        borderWidth: 1,
        borderColor: t.colors[border ?? "line"],
      }}
    >
      <Text size={11} weight={700} tone={tone} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** Where the dispute stands: a dot in the status colour and its word. */
export function StatusChip({ status, testID }: { status: StatusKey; testID?: string }) {
  const t = useTheme();
  const tb = useTranslations("dispute.band.status");
  return (
    <View
      testID={testID}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height: 26,
        paddingHorizontal: 9,
        borderRadius: t.radii.xs,
        borderWidth: 1,
        borderColor: t.colors.line,
        alignSelf: "flex-start",
      }}
    >
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: t.colors[STATUS_TOKEN[status]] }} />
      <Text size={12} weight={700}>
        {tb(status)}
      </Text>
    </View>
  );
}

/** A facts grid (`.cell` + `.k` + `.val`), two columns on the phone. */
export function Facts({ items }: { items: readonly (readonly [string, string])[] }) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        borderWidth: 1,
        borderColor: t.colors.line2,
        borderRadius: t.radii.tile,
        overflow: "hidden",
      }}
    >
      {items.map(([k, v], i) => (
        <View
          key={k}
          style={{
            width: "50%",
            paddingVertical: 9,
            paddingHorizontal: 12,
            borderStartWidth: i % 2 === 1 ? 1 : 0,
            borderTopWidth: i >= 2 ? 1 : 0,
            borderColor: t.colors.line2,
          }}
        >
          <K>{k}</K>
          <Text face="mono" weight={600} size={13} numberOfLines={1} style={{ marginTop: 3 }}>
            {v}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** The thread's rail: the avatar (or icon) and the line under it, in the speaker's colour. */
export function Rail({ children, line, color }: { children: ReactNode; line: boolean; color: string }) {
  const t = useTheme();
  return (
    <View style={{ width: 36, alignItems: "center" }}>
      {children}
      {line ? (
        <View style={{ marginTop: 6, minHeight: 14, width: 2, flex: 1, borderRadius: t.radii.bar, backgroundColor: color }} />
      ) : null}
    </View>
  );
}

/** A round node of the rail (a system line, the wait line). */
export function Node({ icon, tone, size = 28 }: { icon: IconName; tone: Tone; size?: number }) {
  const t = useTheme();
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 1,
        borderColor: t.colors.line,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <Icon name={icon} size={14} tone={tone} strokeWidth={2.3} />
    </View>
  );
}

/**
 * Text with masked spans: a dark bar the public never sees through ("Numéro masqué"). Plain parts
 * are nested texts, so they take the parent's face, size and colour.
 */
export function Segments({ segments }: { segments: Segment[] }) {
  const t = useTheme();
  const tm = useTranslations("dispute.mask");
  return (
    <>
      {segments.map((segment, i) =>
        segment.kind === "text" ? (
          <RNText key={i}>{segment.text}</RNText>
        ) : (
          <RNText
            key={i}
            accessibilityLabel={tm(segment.what)}
            style={{ backgroundColor: t.colors.mask, color: t.colors.mask, borderRadius: t.radii.tag }}
          >
            {"           "}
          </RNText>
        ),
      )}
    </>
  );
}

/** A quiet bordered button of the page (`.ghost`), 44 px tall for the thumb. */
export function Ghost({
  label,
  icon,
  onPress,
  pressed: on = false,
  iconFill = false,
  accessibilityLabel,
  testID,
  style,
}: {
  label?: string;
  icon?: IconName;
  onPress: () => void;
  pressed?: boolean;
  /** A filled icon (the bookmark of a saved dispute). */
  iconFill?: boolean;
  accessibilityLabel?: string;
  testID?: string;
  style?: ViewStyle;
}) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: on }}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        {
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 6,
          minWidth: 40,
          height: 40,
          paddingHorizontal: label ? 12 : 0,
          borderRadius: t.radii.md,
          borderWidth: 1,
          borderColor: on ? t.colors.lineHi : t.colors.line,
          backgroundColor: pressed ? t.colors.panel2 : "transparent",
        },
        style,
      ]}
    >
      {icon ? (
        <View style={icon === "arrowLeft" || icon === "chevronRight" ? { transform: [{ scaleX: rtl ? -1 : 1 }] } : undefined}>
          <Icon name={icon} size={16} tone={on ? "text" : "muted"} fill={iconFill} strokeWidth={2.3} />
        </View>
      ) : null}
      {label ? (
        <Text size={13} weight={700} tone={on ? "text" : "muted"} numberOfLines={1}>
          {label}
        </Text>
      ) : null}
    </Pressable>
  );
}
