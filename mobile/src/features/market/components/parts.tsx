/**
 * The Marché's own small pieces on the phone: its price words for the brand PriceTag, the colour
 * dot and size box, the glass and shade on photos, the feed / grid switch. The product photo, the
 * price tag, the pills, the header and the icon buttons come from the kit and the brand pieces.
 */
import { useId, type ReactNode } from "react";
import { Pressable, View, type ViewStyle } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

import { Text } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { formatDinars } from "@/lib/money";
import { useTheme } from "@/theme";

import { withAlpha } from "../logic";

/* ---------------------------------------------------------------- price */

/** The brand PriceTag's words for a product: the promotion's price when there is one, said aloud. */
export function usePriceTag() {
  const tr = useTranslations("market");
  const locale = useLocale();
  return (price: string | number | null, promo?: string | null) => {
    const amount = formatDinars(promo ?? price, locale);
    return { amount, unit: tr("dt"), label: tr("priceAria", { price: amount }) };
  };
}

/* ---------------------------------------------------------------- variants */

/** A colour of a product (its hex comes from the catalogue: data, not a theme colour). */
export function ColourDot({
  hex,
  size = 16,
  on = false,
}: {
  hex?: string | null;
  size?: number;
  on?: boolean;
}) {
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
      <View
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: hex ?? t.colors.panel2,
        }}
      />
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

/* ---------------------------------------------------------------- feed / grid */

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
            aria-selected={on}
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
