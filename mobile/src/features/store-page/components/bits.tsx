/**
 * Small pieces of the store page the phone's kit does not have (reported as kit needs): the
 * website's brand pieces (Seal, PriceTag, ProductPhoto), a tint gradient, a dashed rule, stars,
 * a section head, a toggle chip, a public masked text.
 */
import { Image } from "expo-image";
import { useEffect, useId, useState, type ReactNode, type RefObject } from "react";
import { Animated, Easing, Pressable, StyleSheet, TextInput, View, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, LinearGradient, Path, RadialGradient, Rect, Stop, Text as SvgText, TextPath } from "react-native-svg";

import { Icon, Text, type IconName } from "@/components/ui";
import { apiOrigin } from "@/lib/config";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { toSegments, type MaskedTextIn } from "@/lib/masked-text";
import { useTheme, type ThemeColors } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import { absUrl, categoryIcon, placeholderTint, tintTokens } from "../logic";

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
  const [x1, y1, x2, y2] = angle === "down" ? ["20%", "0%", "80%", "100%"] : ["0%", "15%", "100%", "85%"];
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

/* ---------------------------------------------------------------- Dashed rule */

/** A dashed line (RN draws dashed borders on all four sides: this keeps one). */
export function Dashed({
  tone = "lineHi",
  vertical = false,
  thickness = 1,
}: {
  tone?: keyof ThemeColors;
  vertical?: boolean;
  thickness?: number;
}) {
  const t = useTheme();
  const inner: ViewStyle = {
    position: "absolute",
    borderWidth: thickness,
    borderStyle: "dashed",
    borderColor: t.colors[tone],
    ...(vertical
      ? { top: -thickness, bottom: -thickness, start: 0, width: thickness * 4 }
      : { start: -thickness, end: -thickness, top: 0, height: thickness * 4 }),
  };
  return (
    <View
      pointerEvents="none"
      style={vertical ? { width: thickness, alignSelf: "stretch", overflow: "hidden" } : { height: thickness, overflow: "hidden" }}
    >
      <View style={inner} />
    </View>
  );
}

/* ---------------------------------------------------------------- Seal */

/**
 * The round seal of the drawings (the facts record): a dotted rim, the words turning slowly on a
 * circle, a disc with the tick, stamped in. Decorative: the title next to it says the same thing.
 * Still when the reader asked for less motion.
 */
export function Seal({ size, text, tone = "green" }: { size: number; text: string; tone?: keyof ThemeColors }) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const arc = `arc${svgId(useId())}`;
  const color = t.colors[tone];
  const [spin] = useState(() => new Animated.Value(0));
  const [stamp] = useState(() => new Animated.Value(t.reducedMotion ? 1 : 0));
  useEffect(() => {
    if (t.reducedMotion) return;
    Animated.timing(stamp, { toValue: 1, duration: 600, easing: Easing.bezier(0.2, 1.5, 0.4, 1), useNativeDriver: true }).start();
    const loop = Animated.loop(
      Animated.timing(spin, { toValue: 1, duration: 50000, easing: Easing.linear, useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [spin, stamp, t.reducedMotion]);
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  const scale = stamp.interpolate({ inputRange: [0, 1], outputRange: [1.9, 1] });
  const turn = stamp.interpolate({ inputRange: [0, 1], outputRange: ["-18deg", "-6deg"] });
  const box = { width: size, height: size };
  return (
    <Animated.View
      aria-hidden
      style={[box, { opacity: stamp, transform: [{ scale }, { rotate: turn }] }]}
    >
      <Svg viewBox="0 0 120 120" width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx="60" cy="60" r="58" fill="none" stroke={color} strokeWidth="1" strokeDasharray="1.5 4.2" opacity={0.8} />
        <Circle cx="60" cy="60" r="38" fill={color} opacity={0.15} />
        <Circle cx="60" cy="60" r="38" fill="none" stroke={color} strokeWidth="1.8" />
        <Path
          d="M5 12.5l4.5 4.5L19 7.5"
          transform="translate(40 40) scale(1.667)"
          fill="none"
          stroke={color}
          strokeWidth="2.1"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
      <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ rotate }] }]}>
        <Svg viewBox="0 0 120 120" width={size} height={size}>
          <Defs>
            <Path id={arc} d="M60 60m-49 0a49 49 0 1 1 98 0a49 49 0 1 1-98 0" />
          </Defs>
          <SvgText fontFamily={fontFamily("mono", 700, rtl)} fontSize="7.4" letterSpacing="2.3" fill={color}>
            <TextPath href={`#${arc}`}>{text}</TextPath>
          </SvgText>
        </Svg>
      </Animated.View>
    </Animated.View>
  );
}

/* ---------------------------------------------------------------- PriceTag */

/** A price on its tag (a label with a hole, the website's PriceTag). */
export function PriceTag({ amount, unit, size = "sm" }: { amount: string; unit: string; size?: "sm" | "md" }) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const h = size === "sm" ? 22 : 30;
  return (
    <View style={{ flexDirection: "row", alignSelf: "flex-start", height: h }} accessibilityLabel={`${amount} ${unit}`}>
      <Svg width={10} height={h} viewBox={`0 0 10 ${h}`} style={rtl ? { transform: [{ scaleX: -1 }] } : undefined}>
        <Path d={`M10 0L10 ${h}L0 ${h / 2}Z`} fill={t.colors.text} />
      </Svg>
      <View
        style={{
          height: h,
          flexDirection: "row",
          alignItems: "center",
          gap: 3,
          paddingStart: 8,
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
          {unit}
        </Text>
      </View>
      <View
        style={{
          position: "absolute",
          start: 7,
          top: h / 2 - 2.5,
          width: 5,
          height: 5,
          borderRadius: 2.5,
          backgroundColor: t.colors.bg,
        }}
      />
    </View>
  );
}

/* ---------------------------------------------------------------- ProductPhoto */

/** A product photo, or its placeholder in a store tint with the category's line icon. */
export function ProductPhoto({
  url,
  seed,
  category,
  dim,
  iconSize = 36,
  style,
}: {
  url?: string | null;
  seed: string;
  category?: string | null;
  dim?: boolean;
  iconSize?: number;
  style?: ViewStyle;
}) {
  const t = useTheme();
  const tint = tintTokens(placeholderTint(seed));
  return (
    <View style={[{ overflow: "hidden", backgroundColor: t.colors[tint.deep] }, style]}>
      {url ? (
        <Image
          source={{ uri: absUrl(url, apiOrigin()) }}
          style={{ width: "100%", height: "100%", opacity: dim ? 0.55 : 1 }}
          contentFit="cover"
          transition={t.reducedMotion ? 0 : 150}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <>
          <Gradient from={t.colors[tint.hi]} to={t.colors[tint.deep]} angle="down" />
          <View style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center", opacity: dim ? 0.5 : 0.85 }]}>
            <Icon name={categoryIcon(category)} size={iconSize} strokeWidth={1.4} tone="onPhoto" />
          </View>
        </>
      )}
    </View>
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
      <View style={{ position: "absolute", top: 0, start: 0, bottom: 0, width: `${fill}%`, overflow: "hidden" }}>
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

/* ---------------------------------------------------------------- SectionHead */

/** A block's head (the showcase, drawing `.sp-bh`): a tint square, a mono label, a rule, an action. */
export function SectionHead({
  label,
  dot,
  action,
  onAction,
}: {
  label: string;
  /** The store's tint (deep), as a colour token. */
  dot: keyof ThemeColors;
  action?: string;
  onAction?: () => void;
}) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 28 }}>
      <View style={{ width: 7, height: 7, borderRadius: 2, backgroundColor: t.colors[dot] }} />
      <Text caps tone="faint" weight={600} accessibilityRole="header">
        {label}
      </Text>
      <View style={{ flex: 1, height: 1, backgroundColor: t.colors.line }} />
      {action ? (
        <Pressable accessibilityRole="button" onPress={onAction} hitSlop={10}>
          <Text size={13} weight={700}>
            {action} ›
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/* ---------------------------------------------------------------- ToggleChip */

/** A filter chip (categories, review filters): filled when on, as the website's `chip()`. */
export function ToggleChip({
  label,
  count,
  on,
  onPress,
  testID,
}: {
  label: string;
  count?: number;
  on: boolean;
  onPress: () => void;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      hitSlop={{ top: 6, bottom: 6 }}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        height: 36,
        paddingHorizontal: 14,
        borderRadius: 18,
        borderWidth: 1,
        borderColor: on ? t.colors.text : t.colors.line,
        backgroundColor: on ? t.colors.text : pressed ? t.colors.panel2 : "transparent",
      })}
    >
      <Text size={13} weight={700} tone={on ? "bg" : "text"} numberOfLines={1}>
        {label}
      </Text>
      {count != null ? (
        <Text face="mono" size={11} tone={on ? "bg" : "muted"} style={{ opacity: 0.8 }}>
          {count}
        </Text>
      ) : null}
    </Pressable>
  );
}

/* ---------------------------------------------------------------- Pill */

/** A small bordered word (a status, "litige", "achat vérifié"). */
export function Pill({
  label,
  tone = "text",
  border = "line",
  icon,
  caps,
}: {
  label: string;
  tone?: keyof ThemeColors;
  border?: keyof ThemeColors;
  icon?: IconName;
  caps?: boolean;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        alignSelf: "flex-start",
        gap: 4,
        minHeight: 22,
        paddingHorizontal: 7,
        borderRadius: t.radii.xs,
        borderWidth: 1,
        borderColor: t.colors[border],
      }}
    >
      {icon ? <Icon name={icon} size={11} tone={tone} /> : null}
      {caps ? (
        <Text caps size={10} weight={700} tone={tone} numberOfLines={1}>
          {label}
        </Text>
      ) : (
        <Text size={11.5} weight={700} tone={tone} numberOfLines={1}>
          {label}
        </Text>
      )}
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
export function Box({ label, extra, children, testID }: { label: string; extra?: ReactNode; children: ReactNode; testID?: string }) {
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

/* ---------------------------------------------------------------- SearchField */

/** "Chercher chez {name}": the search inside the store (the website's field with its magnifier). */
export function SearchField({
  inputRef,
  value,
  onChange,
  placeholder,
}: {
  inputRef: RefObject<TextInput | null>;
  value: string;
  onChange: (q: string) => void;
  placeholder: string;
}) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const tClose = useTranslations("common.actions");
  const [focused, setFocused] = useState(false);
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 9,
        height: 46,
        paddingHorizontal: 12,
        borderRadius: t.radii.tile,
        borderWidth: 1,
        borderColor: focused ? t.colors.lineHi : t.colors.line,
        backgroundColor: t.colors.input,
      }}
    >
      <Icon name="search" size={15} tone="muted" strokeWidth={2.1} />
      <TextInput
        ref={inputRef}
        testID="store-search"
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        accessibilityLabel={placeholder}
        placeholderTextColor={t.colors.faint}
        selectionColor={t.colors.red}
        returnKeyType="search"
        autoCorrect={false}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          flex: 1,
          height: "100%",
          color: t.colors.text,
          fontFamily: fontFamily("sans", 400, rtl),
          fontSize: 15,
          textAlign: rtl ? "right" : "left",
        }}
      />
      {value ? (
        <Pressable accessibilityRole="button" accessibilityLabel={tClose("close")} onPress={() => onChange("")} hitSlop={12}>
          <Icon name="close" size={15} tone="muted" />
        </Pressable>
      ) : null}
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
