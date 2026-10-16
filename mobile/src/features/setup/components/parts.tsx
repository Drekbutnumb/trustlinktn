/**
 * Small pieces the new-store screen shares (website setup.module.css looks + steps/parts.tsx):
 * the store's tint as a context, the mono kicker, a choice pill, a status chip, the line under a
 * refused field, the store's logo, the green seal, a dashed notice, the governorate sheet.
 */
import { Image } from "expo-image";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Animated, Pressable, View, type ViewStyle } from "react-native";
import Svg, { Circle, Defs, Path, Text as SvgText, TextPath, G } from "react-native-svg";

import { Icon, Sheet, Text, type IconName } from "@/components/ui";
import { useLocale, useTranslations } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import { absUrl, stepErrorKey, tintColors, type TintColors } from "../logic";
import { initialsOf, labelOf } from "../web/data";
import type { StoreReference } from "../web/api";

/* ---------------------------------------------------------------- the tint */

const TintContext = createContext<TintColors | null>(null);

/** The store's tint for everything under it (the page's `--st` / `--stx`). */
export function TintProvider({ tint, children }: { tint: string | null | undefined; children: ReactNode }) {
  const t = useTheme();
  const value = tintColors(tint, t.colors as unknown as Record<string, string>, t.mode);
  return <TintContext.Provider value={value}>{children}</TintContext.Provider>;
}

export function useTint(): TintColors {
  const t = useTheme();
  const own = useContext(TintContext);
  return own ?? tintColors(null, t.colors as unknown as Record<string, string>, t.mode);
}

/* ---------------------------------------------------------------- text bits */

/** The mono kicker of a block (drawing `.dp-k`, `.ob-lab`). */
export function Kicker({
  children,
  tone = "faint",
  color,
  style,
}: {
  children: ReactNode;
  tone?: keyof ThemeColors;
  color?: string;
  style?: object;
}) {
  return (
    <Text caps weight={600} size={10.5} tone={tone} style={[color ? { color } : null, style]}>
      {children}
    </Text>
  );
}

/** A quiet line under a field. */
export function Note({ children, tone = "faint" }: { children: ReactNode; tone?: keyof ThemeColors }) {
  return (
    <Text size={12.5} tone={tone} lineHeight={18}>
      {children}
    </Text>
  );
}

/** The line under a field the server (or a hint) refused (`setup.steps.errors.<code>`). */
export function FieldError({ code, max }: { code: string | null | undefined; max?: number }) {
  const t = useTranslations("setup.steps.errors");
  if (!code) return null;
  return (
    <Text size={12.5} weight={600} tone="redText" accessibilityRole="alert" lineHeight={18}>
      {t(stepErrorKey(code), { max: max ?? 0 })}
    </Text>
  );
}

/* ---------------------------------------------------------------- pills and chips */

/** A pill to pick (drawing `.sp-chipb`): picked = the text colour as its ground. 44 px to tap. */
export function Pill({
  label,
  on,
  onPress,
  icon,
  mono,
  testID,
}: {
  label: string;
  on: boolean;
  onPress: () => void;
  icon?: IconName;
  mono?: boolean;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      onPress={onPress}
      hitSlop={{ top: 5, bottom: 5 }}
      style={({ pressed }) => ({
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        minHeight: 36,
        paddingHorizontal: 13,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: on ? t.colors.text : pressed ? t.colors.lineHi : t.colors.line,
        backgroundColor: on ? t.colors.text : "transparent",
      })}
    >
      {icon ? <Icon name={icon} size={13} tone={on ? "bg" : "muted"} /> : null}
      <Text face={mono ? "mono" : "sans"} size={13} weight={700} tone={on ? "bg" : "muted"}>
        {label}
      </Text>
    </Pressable>
  );
}

/** A small status chip (drawing `.hm-chip`) in a colour token. */
export function StatusChip({
  label,
  tone,
  dot,
  icon,
}: {
  label: string;
  tone: keyof ThemeColors;
  dot?: boolean;
  icon?: IconName;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        height: 24,
        paddingHorizontal: 8,
        borderRadius: 7,
        borderWidth: 1,
        borderColor: t.colors.line,
        alignSelf: "flex-start",
      }}
    >
      {dot ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: t.colors[tone] }} /> : null}
      {icon ? <Icon name={icon} size={11} tone={tone} strokeWidth={2.4} /> : null}
      <Text size={11.5} weight={700} tone={tone} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** A grey bar where the page will show something not written yet (drawing `.skeleton`). */
export function Bar({ width, height = 8 }: { width: ViewStyle["width"]; height?: number }) {
  const t = useTheme();
  return <View style={{ width, height, borderRadius: 4, backgroundColor: t.colors.line2 }} />;
}

/** A dashed notice with an icon (drawing `.ob-warn`): warn by default. */
export function Notice({
  icon,
  tone = "warnText",
  dashed = true,
  children,
}: {
  icon: IconName;
  tone?: keyof ThemeColors;
  dashed?: boolean;
  children: ReactNode;
}) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        gap: 11,
        paddingHorizontal: 14,
        paddingVertical: 12,
        borderRadius: t.radii.strip,
        borderWidth: dashed ? 1.5 : 1,
        borderStyle: dashed ? "dashed" : "solid",
        borderColor: tone === "muted" ? t.colors.line2 : t.colors[tone],
      }}
    >
      <View style={{ paddingTop: 2 }}>
        <Icon name={icon} size={17} tone={tone} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>{children}</View>
    </View>
  );
}

/* ---------------------------------------------------------------- the store's logo */

/** The store's logo, or its initials on its deep tint (drawing `logoSm`, `avMock`). */
export function StoreLogo({
  name,
  url,
  size = 38,
  round = false,
}: {
  name: string;
  url: string | null | undefined;
  size?: number;
  round?: boolean;
}) {
  const t = useTheme();
  const tint = useTint();
  const src = absUrl(url);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: round ? size / 2 : t.radii.tile,
        backgroundColor: tint.st,
        borderWidth: round ? 3 : 0,
        borderColor: t.colors.paper,
        alignItems: "center",
        justifyContent: "center",
        overflow: "hidden",
      }}
    >
      {src ? (
        <Image source={{ uri: src }} style={{ width: "100%", height: "100%" }} contentFit="cover" />
      ) : (
        <Text face="display" weight={700} size={Math.round(size * 0.34)} tone="onRed">
          {initialsOf(name)}
        </Text>
      )}
    </View>
  );
}

/* ---------------------------------------------------------------- the seal */

/**
 * The green seal (drawing `ob-seal`): a dashed ring, the words around it, the check in the middle.
 * It lands with a short stamp, unless the reader asked for less motion.
 */
export function Seal({ size, text, tone = "green" }: { size: number; text: string; tone?: keyof ThemeColors }) {
  const t = useTheme();
  const color = t.colors[tone];
  const [scale] = useState(() => new Animated.Value(t.reducedMotion ? 1 : 1.35));
  const [opacity] = useState(() => new Animated.Value(t.reducedMotion ? 1 : 0));
  useEffect(() => {
    if (t.reducedMotion) return;
    Animated.parallel([
      Animated.spring(scale, { toValue: 1, friction: 6, tension: 120, useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 1, duration: t.durations.base, useNativeDriver: true }),
    ]).start();
  }, [scale, opacity, t.reducedMotion, t.durations.base]);
  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: size, height: size, opacity, transform: [{ scale }] }}
    >
      <Svg width={size} height={size} viewBox="0 0 120 120">
        <Defs>
          <Path id="seal-arc" d="M60 60m-49 0a49 49 0 1 1 98 0a49 49 0 1 1-98 0" />
        </Defs>
        <Circle cx={60} cy={60} r={58} fill="none" stroke={color} strokeWidth={1} strokeDasharray="1.5 4.2" opacity={0.8} />
        <G>
          <SvgText fill={color} fontSize={7.4} fontWeight="700" letterSpacing={2.3} fontFamily={fontFamily("mono", 700, false)}>
            <TextPath href="#seal-arc">{text}</TextPath>
          </SvgText>
        </G>
        <Circle cx={60} cy={60} r={38} fill={color} opacity={0.15} />
        <Circle cx={60} cy={60} r={38} fill="none" stroke={color} strokeWidth={1.8} />
        <Path
          d="M5 12.5l4.5 4.5L19 7.5"
          transform="translate(40 40) scale(1.667)"
          fill="none"
          stroke={color}
          strokeWidth={2.1}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </Animated.View>
  );
}

/* ---------------------------------------------------------------- the governorates */

/**
 * The 24 governorates as pills in a sheet (the website opens them under a button): one tap picks
 * and closes. Used for the shop's governorate and for "Vous expédiez depuis".
 */
export function GovernorateSheet({
  open,
  title,
  reference,
  value,
  onPick,
  onClose,
}: {
  open: boolean;
  title: string;
  reference: StoreReference;
  value: string | null;
  onPick: (code: string) => void;
  onClose: () => void;
}) {
  const locale = useLocale();
  return (
    <Sheet open={open} onClose={onClose} title={title} testID="governorate-sheet">
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
        {reference.governorates.map((gov) => (
          <Pill
            key={gov.code}
            testID={`gov-${gov.code}`}
            label={labelOf(gov.name, locale)}
            on={value === gov.code}
            onPress={() => {
              onPick(gov.code);
              onClose();
            }}
          />
        ))}
      </View>
    </Sheet>
  );
}

/** A button that looks like a field (drawing `.sp-in` with a pin): opens a picker. */
export function PickerField({
  label,
  value,
  placeholder,
  icon = "mapPin",
  onPress,
  accessibilityLabel,
  testID,
}: {
  label?: string;
  value: string;
  placeholder: string;
  icon?: IconName;
  onPress: () => void;
  accessibilityLabel: string;
  testID?: string;
}) {
  const t = useTheme();
  return (
    <View style={{ gap: 6 }}>
      {label ? <Kicker>{label}</Kicker> : null}
      <Pressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        onPress={onPress}
        style={({ pressed }) => ({
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          minHeight: 46,
          paddingHorizontal: 12,
          borderRadius: t.radii.md,
          borderWidth: 1,
          borderColor: pressed ? t.colors.lineHi : t.colors.line,
          backgroundColor: t.colors.input,
        })}
      >
        <Icon name={icon} size={14} tone="muted" />
        <Text style={{ flex: 1 }} numberOfLines={1} tone={value ? "text" : "faint"}>
          {value || placeholder}
        </Text>
        <Icon name="chevronDown" size={14} tone="muted" />
      </Pressable>
    </View>
  );
}
