/**
 * Small pieces the "Ma boutique" screens share on the phone: the website's PriceTag and
 * ProductPhoto (components/brand), a section kicker with its dot, a toggle pill (the website's
 * filter chips), a checkbox with a big tap area, a progress bar, a loading / error block.
 * Kit candidates (reported): PriceTag, ProductPhoto, Pill, CheckBox, Bar.
 */
import { Image } from "expo-image";
import { type ReactNode } from "react";
import { ActivityIndicator, Pressable, View, type ViewStyle } from "react-native";
import Svg, { Polygon } from "react-native-svg";

import { Button, Icon, Skeleton, Text, type IconName } from "@/components/ui";
import { apiOrigin } from "@/lib/config";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";

/* ---------------------------------------------------------------- photos */

const TINTS = ["Sable", "Terracotta", "Olive", "Ocean", "Prune", "Ardoise"] as const;

/** A stable tint for a product without a photo (the website's ProductPhoto placeholder). */
export function tintOf(seed: string): (typeof TINTS)[number] {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return TINTS[h % TINTS.length];
}

/** A URL the API sends relative ("/media/…") made absolute for the phone. */
export function absoluteUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  return /^(https?:|data:|blob:|file:)/.test(url) ? url : `${apiOrigin()}${url.startsWith("/") ? "" : "/"}${url}`;
}

/** A product photo, or its placeholder in a tint with the tag icon. */
export function ProductPhoto({
  url,
  seed,
  width,
  height,
  radius,
  dim = false,
  style,
}: {
  url?: string | null;
  seed: string;
  width: ViewStyle["width"];
  height: number;
  radius?: number;
  dim?: boolean;
  style?: ViewStyle;
}) {
  const t = useTheme();
  const uri = absoluteUrl(url);
  const tint = `tint${tintOf(seed)}` as keyof ThemeColors;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        {
          width,
          height,
          borderRadius: radius ?? t.radii.md,
          overflow: "hidden",
          backgroundColor: t.colors[tint],
          opacity: dim ? 0.6 : 1,
        },
        style,
      ]}
    >
      {uri ? (
        <Image source={{ uri }} style={{ flex: 1 }} contentFit="cover" transition={t.reducedMotion ? 0 : 150} />
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", opacity: 0.85 }}>
          <Icon name="tag" size={Math.round(Math.min(height, 120) * 0.36)} tone="onPhoto" strokeWidth={1.4} />
        </View>
      )}
    </View>
  );
}

/* ---------------------------------------------------------------- PriceTag */

/** A price on its tag (a label with a hole), as the website's brand PriceTag. */
export function PriceTag({ amount, unit, size = "sm" }: { amount: string; unit: string; size?: "sm" | "md" }) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const h = size === "sm" ? 24 : 30;
  return (
    <View
      accessible
      accessibilityLabel={`${amount} ${unit}`}
      style={{ flexDirection: "row", alignSelf: "flex-start", height: h }}
    >
      <Svg width={9} height={h} style={rtl ? { transform: [{ scaleX: -1 }] } : undefined}>
        <Polygon points={`9,0 9,${h} 0,${h / 2}`} fill={t.colors.text} />
      </Svg>
      <View
        style={{
          height: h,
          justifyContent: "center",
          backgroundColor: t.colors.text,
          borderTopEndRadius: t.radii.xs,
          borderBottomEndRadius: t.radii.xs,
          paddingStart: 6,
          paddingEnd: size === "sm" ? 8 : 11,
        }}
      >
        <View
          style={{
            position: "absolute",
            start: -2,
            top: h / 2 - 2.5,
            width: 5,
            height: 5,
            borderRadius: 2.5,
            backgroundColor: t.colors.bg,
          }}
        />
        <Text face="mono" weight={700} size={size === "sm" ? 12.5 : 16} tone="bg" numberOfLines={1}>
          {amount}{" "}
          <Text face="mono" weight={700} size={10} tone="bg">
            {unit}
          </Text>
        </Text>
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- Kicker */

/** A section's mono kicker with its coloured dot ("LA FILE DU JOUR · 6"). */
export function Kicker({
  children,
  dot,
  tone = "muted",
  end,
}: {
  children: ReactNode;
  /** The dot's colour token (the tab's tint); none: no dot. */
  dot?: keyof ThemeColors;
  tone?: keyof ThemeColors;
  end?: ReactNode;
}) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      {dot ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: t.colors[dot] }} /> : null}
      <Text caps size={10.5} weight={600} tone={tone} accessibilityRole="header">
        {children}
      </Text>
      <View style={{ flex: 1, height: 1, backgroundColor: t.colors.line2 }} />
      {end}
    </View>
  );
}

/* ---------------------------------------------------------------- Pill */

/** A toggle pill (the website's filter chips: `border-text bg-text text-bg` when on). */
export function Pill({
  label,
  count,
  on,
  onPress,
  small = false,
  strike = false,
  testID,
  icon,
}: {
  label: string;
  count?: number | string | null;
  on: boolean;
  onPress: () => void;
  small?: boolean;
  /** Struck through in red (a governorate taken out of delivery). */
  strike?: boolean;
  testID?: string;
  icon?: IconName;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      hitSlop={small ? 6 : 2}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height: small ? 34 : 38,
        paddingHorizontal: 13,
        borderRadius: (small ? 34 : 38) / 2,
        borderWidth: 1,
        borderColor: strike ? t.colors.red : on ? t.colors.text : t.colors.line,
        backgroundColor: on ? t.colors.text : pressed ? t.colors.panel2 : "transparent",
      })}
    >
      {icon ? <Icon name={icon} size={13} tone={on ? "bg" : "muted"} /> : null}
      <Text
        size={small ? 12.5 : 13}
        weight={700}
        tone={strike ? "redText" : on ? "bg" : "text"}
        style={strike ? { textDecorationLine: "line-through" } : undefined}
        numberOfLines={1}
      >
        {label}
      </Text>
      {count !== undefined && count !== null && count !== "" ? (
        <Text face="mono" size={11.5} tone={on ? "bg" : "muted"}>
          {String(count)}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** A row of pills that scrolls sideways on a narrow phone (filters). */
export function PillRow({ children }: { children: ReactNode }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>{children}</View>;
}

/* ---------------------------------------------------------------- CheckBox */

/** A square checkbox with a 44 px tap area (pick an order, tick a packed parcel). */
export function CheckBox({
  on,
  onChange,
  label,
  size = 22,
  testID,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  label: string;
  size?: number;
  testID?: string;
}) {
  const t = useTheme();
  const pad = Math.max(0, (44 - size) / 2);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      onPress={() => onChange(!on)}
      hitSlop={pad}
      style={{
        width: size,
        height: size,
        borderRadius: size > 30 ? t.radii.tile : t.radii.xs,
        borderWidth: 2,
        borderColor: on ? t.colors.green : t.colors.lineHi,
        backgroundColor: on ? t.colors.green : "transparent",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {on ? <Icon name="check" size={Math.round(size * 0.6)} tone="bg" strokeWidth={3} /> : null}
    </Pressable>
  );
}

/* ---------------------------------------------------------------- Bar */

/** A thin progress bar (the sheet's completeness, packed parcels). */
export function Bar({ ratio, tone = "red" }: { ratio: number; tone?: keyof ThemeColors }) {
  const t = useTheme();
  const pct = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <View style={{ height: 6, borderRadius: t.radii.bar, backgroundColor: t.colors.panel2, overflow: "hidden" }}>
      <View style={{ width: `${pct}%`, height: "100%", backgroundColor: t.colors[tone] }} />
    </View>
  );
}

/* ---------------------------------------------------------------- loading and errors */

/** While a part loads: a few skeleton lines; on an error: its words and "Réessayer". */
export function LoadBlock({
  loading,
  error,
  onRetry,
  lines = 3,
}: {
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  lines?: number;
}) {
  const tCommon = useTranslations("common.actions");
  if (error)
    return (
      <View style={{ gap: 10, paddingVertical: 12, alignItems: "flex-start" }}>
        <Text tone="redText" size={14} accessibilityRole="alert">
          {error}
        </Text>
        <Button label={tCommon("retry")} variant="outline" size="sm" icon="refresh" onPress={onRetry} />
      </View>
    );
  if (!loading) return null;
  return (
    <View style={{ gap: 10 }}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} height={i === 0 ? 22 : 56} radius={12} />
      ))}
    </View>
  );
}

/** A small spinner in the text colour (a photo on its way). */
export function Spinner() {
  const t = useTheme();
  return <ActivityIndicator size="small" color={t.colors.muted} />;
}
