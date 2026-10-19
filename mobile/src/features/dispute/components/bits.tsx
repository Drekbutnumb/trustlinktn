import { type ReactNode } from "react";
import { Pressable, Text as RNText, View, type ViewStyle } from "react-native";

import { Icon, OutlineChip, Text, type IconName } from "@/components/ui";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

import { STATUS_TOKEN } from "../data";
import type { Segment, StatusKey } from "../web/types";

type Tone = keyof ThemeColors;

export function K({ children, tone = "faint" }: { children: ReactNode; tone?: Tone }) {
  return (
    <Text face="mono" weight={600} size={10.5} tone={tone} style={{ letterSpacing: 1.2 }}>
      {children}
    </Text>
  );
}

export function Fade() {
  const t = useTheme();
  return <View style={{ flex: 1, height: 1, backgroundColor: t.colors.line, opacity: 0.6 }} />;
}

export function Vr({ height = 14 }: { height?: number }) {
  const t = useTheme();
  return <View style={{ width: 1, height, backgroundColor: t.colors.line }} />;
}

export function StatusChip({ status, testID }: { status: StatusKey; testID?: string }) {
  const tb = useTranslations("dispute.band.status");
  return (
    <OutlineChip
      size="lg"
      tone="text"
      dot={STATUS_TOKEN[status]}
      label={tb(status)}
      testID={testID}
    />
  );
}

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

export function Rail({
  children,
  line,
  color,
}: {
  children: ReactNode;
  line: boolean;
  color: string;
}) {
  const t = useTheme();
  return (
    <View style={{ width: 36, alignItems: "center" }}>
      {children}
      {line ? (
        <View
          style={{
            marginTop: 6,
            minHeight: 14,
            width: 2,
            flex: 1,
            borderRadius: t.radii.bar,
            backgroundColor: color,
          }}
        />
      ) : null}
    </View>
  );
}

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
            style={{
              backgroundColor: t.colors.mask,
              color: t.colors.mask,
              borderRadius: t.radii.tag,
            }}
          >
            {"           "}
          </RNText>
        ),
      )}
    </>
  );
}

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
      aria-selected={on}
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
        <View
          style={
            icon === "arrowLeft" || icon === "chevronRight"
              ? { transform: [{ scaleX: rtl ? -1 : 1 }] }
              : undefined
          }
        >
          <Icon
            name={icon}
            size={16}
            tone={on ? "text" : "muted"}
            fill={iconFill}
            strokeWidth={2.3}
          />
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
