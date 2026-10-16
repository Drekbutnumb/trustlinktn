/**
 * Small pieces of the store page: a tint gradient, stars, a public masked text, a section box, a
 * dashed empty line. The seal, the price tag, the product photo, the dashed rule, the section
 * label, the pills and the search field come from the kit and the brand pieces.
 */
import { useId, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from "react-native-svg";

import { Icon, Text } from "@/components/ui";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { toSegments, type MaskedTextIn } from "@/lib/masked-text";
import { useTheme, type ThemeColors } from "@/theme";

const svgId = (raw: string) => raw.replace(/[^a-zA-Z0-9_-]/g, "");

/* ---------------------------------------------------------------- Gradient */

/** A two-colour gradient filling its parent (the cover, the logo, a tint swatch, a placeholder). */
export function Gradient({
  from,
  to,
  angle = "diagonal",
  glow,
  shade,
}: {
  from: string;
  to: string;
  /** diagonal = 120deg (cover), down = 160deg (photo placeholder). */
  angle?: "diagonal" | "down";
  /** A soft light spot near the top end (the cover's radial highlight). */
  glow?: string;
  /** A darkening towards the foot in this colour (the cover's shade). */
  shade?: string;
}) {
  const id = svgId(useId());
  const { rtl } = useAppLocale();
  const [x1, y1, x2, y2] =
    angle === "down" ? ["20%", "0%", "80%", "100%"] : ["0%", "15%", "100%", "85%"];
  return (
    <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
      <Defs>
        <LinearGradient id={`g${id}`} x1={x1} y1={y1} x2={x2} y2={y2}>
          <Stop offset="0" stopColor={from} />
          <Stop offset="1" stopColor={to} />
        </LinearGradient>
        {glow ? (
          <RadialGradient id={`r${id}`} cx={rtl ? "22%" : "78%"} cy="20%" rx="60%" ry="90%">
            <Stop offset="0" stopColor={glow} stopOpacity={0.34} />
            <Stop offset="0.7" stopColor={glow} stopOpacity={0} />
          </RadialGradient>
        ) : null}
        {shade ? (
          <LinearGradient id={`s${id}`} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0.4" stopColor={shade} stopOpacity={0} />
            <Stop offset="1" stopColor={shade} stopOpacity={0.5} />
          </LinearGradient>
        ) : null}
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" fill={`url(#g${id})`} />
      {glow ? <Rect x="0" y="0" width="100%" height="100%" fill={`url(#r${id})`} /> : null}
      {shade ? <Rect x="0" y="0" width="100%" height="100%" fill={`url(#s${id})`} /> : null}
    </Svg>
  );
}

/* ---------------------------------------------------------------- Stars */

/** The average on five stars: grey ones, the filled part drawn over them. */
export function StarsFill({ fill, size = 15 }: { fill: number; size?: number }) {
  const row = (tone: keyof ThemeColors) => (
    <View style={{ flexDirection: "row" }}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Icon key={i} name="star" size={size} fill tone={tone} strokeWidth={1} />
      ))}
    </View>
  );
  return (
    <View style={{ alignSelf: "flex-start" }} aria-hidden>
      {row("lineHi")}
      <View
        style={{
          position: "absolute",
          top: 0,
          start: 0,
          bottom: 0,
          width: `${fill}%`,
          overflow: "hidden",
        }}
      >
        <View style={{ width: size * 5 }}>{row("text")}</View>
      </View>
    </View>
  );
}

/** A review's stars (1-5), in the warning colour as on the website. */
export function ReviewStars({ n, label }: { n: number; label: string }) {
  return (
    <View style={{ flexDirection: "row", gap: 2 }} accessibilityLabel={label} accessible>
      {[1, 2, 3, 4, 5].map((i) => (
        <View key={i} style={{ opacity: i <= n ? 1 : 0.25 }}>
          <Icon name="star" size={12} fill tone="warnText" strokeWidth={1.4} />
        </View>
      ))}
    </View>
  );
}

/* ---------------------------------------------------------------- MaskedText */

/**
 * A public dispute text with its masked parts (`{text, masks}`): plain parts as text, each masked
 * part as a bar nobody sees through, read aloud as what it was ("Numéro masqué").
 */
export function MaskedText({
  text,
  size = 14,
  weight = 400,
  tone = "text",
  lines,
}: {
  text: unknown;
  size?: number;
  weight?: 400 | 500 | 600 | 700;
  tone?: keyof ThemeColors;
  lines?: number;
}) {
  const t = useTheme();
  const tm = useTranslations("dispute.mask");
  const value: MaskedTextIn | null =
    typeof text === "string"
      ? { text, masks: [] }
      : text && typeof text === "object"
        ? (text as MaskedTextIn)
        : null;
  const segments = toSegments(value);
  if (!segments.length) return null;
  return (
    <Text size={size} weight={weight} tone={tone} numberOfLines={lines}>
      {segments.map((s, i) =>
        s.kind === "text" ? (
          s.text
        ) : (
          <Text
            key={i}
            size={size}
            accessibilityLabel={tm(s.what)}
            style={{ backgroundColor: t.colors.mask2, color: t.colors.mask2, borderRadius: 3 }}
          >
            {" ▇▇▇▇ "}
          </Text>
        ),
      )}
    </Text>
  );
}

/* ---------------------------------------------------------------- Box */

/** A section of the page with its mono label (the side cards, Infos). */
export function Box({
  label,
  extra,
  children,
  testID,
}: {
  label: string;
  extra?: ReactNode;
  children: ReactNode;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <View
      testID={testID}
      style={{
        padding: 14,
        gap: 8,
        borderRadius: t.radii.lg,
        borderWidth: 1,
        borderColor: t.colors.line,
        backgroundColor: t.colors.panel,
      }}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Text caps tone="muted" weight={600} style={{ flex: 1 }} accessibilityRole="header">
          {label}
        </Text>
        {extra}
      </View>
      {children}
    </View>
  );
}

/** A dashed empty line (no products, no reviews...). */
export function EmptyLine({ text, testID }: { text: string; testID?: string }) {
  const t = useTheme();
  return (
    <View
      testID={testID}
      style={{
        padding: 22,
        borderRadius: t.radii.lg,
        borderWidth: 1,
        borderStyle: "dashed",
        borderColor: t.colors.line,
      }}
    >
      <Text size={14} tone="muted" align="center">
        {text}
      </Text>
    </View>
  );
}
