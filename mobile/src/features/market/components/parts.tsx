/**
 * The Marché's small pieces on the phone (the website's brand ProductPhoto and PriceTag, the market
 * chips, the colour dot and size box, a screen's top bar). Kit candidates: see the report.
 */
import { Image } from "expo-image";
import { router, type Href } from "expo-router";
import { useId, type ReactNode } from "react";
import { Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Polygon, RadialGradient, Rect, Stop } from "react-native-svg";

import { Icon, Text, Title, type IconName } from "@/components/ui";
import { apiOrigin } from "@/lib/config";
import { useAppLocale, useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { useTheme, type ThemeColors } from "@/theme";

import { CATEGORY_ICONS } from "../data";
import { absoluteUrl, tintOf, withAlpha } from "../logic";

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/* ---------------------------------------------------------------- ProductPhoto */

/**
 * A product photo, or its placeholder in a store tint with the category's line icon (the demo has
 * few real photos). Decorative: the name is always printed next to it.
 */
export function ProductPhoto({
  url,
  seed,
  category,
  fit = "cover",
  dim = false,
  style,
}: {
  url?: string | null;
  seed: string;
  category?: string | null;
  fit?: "cover" | "contain";
  dim?: boolean;
  style?: ViewStyle;
}) {
  const t = useTheme();
  const gid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const tint = tintOf(seed);
  const base = t.colors[`tint${cap(tint)}` as keyof ThemeColors];
  const deep = t.colors[`tint${cap(tint)}Deep` as keyof ThemeColors];
  const src = absoluteUrl(url, apiOrigin());
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ overflow: "hidden", backgroundColor: src ? t.colors.mask : base }, style]}
    >
      {src ? (
        <Image
          source={{ uri: src }}
          style={StyleSheet.absoluteFill}
          contentFit={fit}
          transition={t.reducedMotion ? 0 : t.durations.base}
          recyclingKey={src}
        />
      ) : (
        <>
          <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id={`l${gid}`} x1="0.3" y1="0" x2="0.7" y2="1">
                <Stop offset="0" stopColor={base} />
                <Stop offset="1" stopColor={deep} />
              </LinearGradient>
              <RadialGradient id={`r${gid}`} cx="30" cy="20" r="70" gradientUnits="userSpaceOnUse">
                <Stop offset="0" stopColor={base} stopOpacity={0.85} />
                <Stop offset="1" stopColor={base} stopOpacity={0} />
              </RadialGradient>
            </Defs>
            <Rect x="0" y="0" width="100" height="100" fill={`url(#l${gid})`} />
            <Rect x="0" y="0" width="100" height="100" fill={`url(#r${gid})`} />
          </Svg>
          {category !== undefined ? (
            <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center", opacity: 0.85 }]}>
              <Icon name={(category && CATEGORY_ICONS[category]) || "tag"} size={36} strokeWidth={1.4} tone="onPhoto" />
            </View>
          ) : null}
        </>
      )}
      {dim ? <View style={[StyleSheet.absoluteFill, { backgroundColor: t.colors.bg, opacity: 0.5 }]} /> : null}
    </View>
  );
}

/* ---------------------------------------------------------------- PriceTag */

/** The price on its tag (a label with a hole): the promotion's price when there is one. */
export function PriceTag({
  price,
  promo,
  size = "md",
  style,
}: {
  price: string | number | null;
  promo?: string | null;
  size?: "sm" | "md";
  style?: ViewStyle;
}) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const locale = useLocale();
  const tr = useTranslations("market");
  const amount = formatDinars(promo ?? price, locale);
  const h = size === "sm" ? 24 : 32;
  return (
    <View
      accessible
      accessibilityLabel={tr("priceAria", { price: amount })}
      style={[{ flexDirection: "row", alignSelf: "flex-start", height: h }, style]}
    >
      <Svg width={11} height={h} style={rtl ? { transform: [{ scaleX: -1 }] } : undefined}>
        <Polygon points={`11,0 11,${h} 0,${h / 2}`} fill={t.colors.text} />
        <Circle cx={8} cy={h / 2} r={size === "sm" ? 2 : 2.5} fill={t.colors.bg} />
      </Svg>
      <View
        style={{
          height: h,
          flexDirection: "row",
          alignItems: "center",
          gap: 3,
          paddingStart: size === "sm" ? 3 : 5,
          paddingEnd: size === "sm" ? 9 : 12,
          backgroundColor: t.colors.text,
          borderTopEndRadius: t.radii.xs,
          borderBottomEndRadius: t.radii.xs,
        }}
      >
        <Text face="mono" weight={700} size={size === "sm" ? 13 : 17} tone="bg" lineHeight={h - 4}>
          {amount}
        </Text>
        <Text face="mono" weight={700} size={10.5} tone="bg" lineHeight={h - 4}>
          {tr("dt")}
        </Text>
      </View>
    </View>
  );
}

/* ---------------------------------------------------------------- chips */

/** The Marché's chip (sorts, categories, filters): filled with the text colour when on. */
export function FilterChip({
  label,
  on = false,
  onPress,
  icon,
  count,
  mono = false,
  testID,
  accessibilityLabel,
}: {
  label: string;
  on?: boolean;
  onPress: () => void;
  icon?: IconName;
  count?: number;
  mono?: boolean;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={{ top: 6, bottom: 6 }}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height: 36,
        paddingHorizontal: 13,
        borderRadius: t.radii.pill,
        borderWidth: 1,
        borderColor: on ? t.colors.text : t.colors.line,
        backgroundColor: on ? t.colors.text : pressed ? t.colors.panel2 : "transparent",
      })}
    >
      {icon ? <Icon name={icon} size={14} tone={on ? "bg" : "text"} /> : null}
      <Text face={mono ? "mono" : "sans"} size={13} weight={700} tone={on ? "bg" : "text"} numberOfLines={1}>
        {label}
      </Text>
      {count ? (
        <View
          style={{
            minWidth: 18,
            height: 18,
            borderRadius: 9,
            paddingHorizontal: 4,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: t.colors.red,
          }}
        >
          <Text face="mono" size={10.5} weight={700} tone="onRed" lineHeight={14}>
            {String(count)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/** A colour of a product (its hex comes from the catalogue: data, not a theme colour). */
export function ColourDot({ hex, size = 16, on = false }: { hex?: string | null; size?: number; on?: boolean }) {
  const t = useTheme();
  return (
    <View
      style={{
        width: size + 4,
        height: size + 4,
        borderRadius: (size + 4) / 2,
        borderWidth: on ? 2 : 1,
        borderColor: on ? t.colors.text : t.colors.lineHi,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: hex ?? t.colors.panel2 }} />
    </View>
  );
}

/** A size (or another value) in its box; struck through when out of stock. */
export function SizeBox({ label, out = false }: { label: string; out?: boolean }) {
  const t = useTheme();
  return (
    <View
      style={{
        minWidth: 30,
        height: 28,
        paddingHorizontal: 6,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1,
        borderColor: t.colors.line,
        borderRadius: t.radii.sm,
      }}
    >
      <Text
        face="mono"
        size={12}
        tone={out ? "muted" : "text"}
        style={out ? { textDecorationLine: "line-through" } : undefined}
      >
        {label}
      </Text>
    </View>
  );
}

/* ---------------------------------------------------------------- on photos */

/** The dark glass behind words on a photo (store name, "+2", the age of a product). */
export function Glass({
  children,
  style,
  round = true,
}: {
  children: ReactNode;
  style?: ViewStyle;
  round?: boolean;
}) {
  const t = useTheme();
  return (
    <View
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          gap: 7,
          borderWidth: 1,
          borderColor: withAlpha(t.colors.onPhoto, 0.25),
          borderRadius: round ? t.radii.pill : t.radii.md,
          backgroundColor: withAlpha(t.colors.mask, 0.55),
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

/** The shade under words at the bottom of a photo (the website's `.over` gradient). */
export function Shade({ height = 120 }: { height?: number }) {
  const t = useTheme();
  const gid = useId().replace(/[^a-zA-Z0-9]/g, "");
  return (
    <Svg
      pointerEvents="none"
      width="100%"
      height={height}
      style={{ position: "absolute", start: 0, end: 0, bottom: 0 }}
      viewBox="0 0 10 10"
      preserveAspectRatio="none"
    >
      <Defs>
        <LinearGradient id={`s${gid}`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={t.colors.mask} stopOpacity={0} />
          <Stop offset="1" stopColor={t.colors.mask} stopOpacity={0.72} />
        </LinearGradient>
      </Defs>
      <Rect x="0" y="0" width="10" height="10" fill={`url(#s${gid})`} />
    </Svg>
  );
}

/* ---------------------------------------------------------------- top bar */

/** Back to where the reader came from (or the home when the page was opened from a link). */
export function goBack(fallback: string = "/home") {
  if (router.canGoBack()) router.back();
  else router.replace(fallback as Href);
}

/** A pushed screen's top: back, the title, actions at the end. */
export function TopBar({
  title,
  end,
  onBack = () => goBack(),
  backLabel,
}: {
  title?: string;
  end?: ReactNode;
  onBack?: () => void;
  backLabel: string;
}) {
  const { rtl } = useAppLocale();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, minHeight: 48 }}>
      <IconButton icon={rtl ? "arrowRight" : "arrowLeft"} label={backLabel} onPress={onBack} testID="back" />
      {title ? (
        <Title size={22} style={{ flex: 1 }} numberOfLines={1} accessibilityRole="header">
          {title}
        </Title>
      ) : (
        <View style={{ flex: 1 }} />
      )}
      {end}
    </View>
  );
}

/** A 44 px icon button (the website's ghost icon buttons), with an optional count. */
export function IconButton({
  icon,
  label,
  onPress,
  on = false,
  count,
  disabled,
  testID,
  tone,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  on?: boolean;
  count?: number;
  disabled?: boolean;
  testID?: string;
  tone?: keyof ThemeColors;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on, disabled: !!disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        height: 44,
        borderRadius: t.radii.md,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: pressed ? t.colors.panel2 : "transparent",
        opacity: disabled ? 0.5 : 1,
      })}
    >
      <Icon name={icon} size={20} tone={tone ?? (on ? "red" : "text")} fill={on && icon === "bookmark"} />
      {count ? (
        <View
          style={{
            position: "absolute",
            top: 4,
            end: 2,
            minWidth: 18,
            height: 18,
            borderRadius: 9,
            paddingHorizontal: 4,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: t.colors.red,
          }}
        >
          <Text face="mono" size={10.5} weight={700} tone="onRed" lineHeight={14}>
            {count > 99 ? "99+" : String(count)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );
}

/** A two or three way switch that keeps its own width (the website's small pressed-button groups). */
export function Toggle<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
  label?: string;
}) {
  const t = useTheme();
  return (
    <View
      accessibilityLabel={label}
      style={{
        flexDirection: "row",
        flexShrink: 0,
        padding: 3,
        gap: 2,
        borderWidth: 1,
        borderColor: t.colors.line,
        borderRadius: t.radii.md,
      }}
    >
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable
            key={o.id}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.id)}
            hitSlop={{ top: 6, bottom: 6 }}
            style={{
              height: 32,
              justifyContent: "center",
              paddingHorizontal: 12,
              borderRadius: t.radii.sm,
              backgroundColor: on ? t.colors.panel2 : "transparent",
            }}
          >
            <Text size={13} weight={700} tone={on ? "text" : "muted"}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A small mono section label with its rule (the website's `dp-k` + `dp-rule`). */
export function SectionLabel({ children, end }: { children: string; end?: ReactNode }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      <Text tone="muted" weight={500} caps size={11} accessibilityRole="header">
        {children}
      </Text>
      <View style={{ flex: 1, height: 1, backgroundColor: t.colors.line }} />
      {end}
    </View>
  );
}
