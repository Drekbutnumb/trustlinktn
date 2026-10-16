import * as Haptics from "expo-haptics";
import {
  ActivityIndicator,
  Platform,
  View,
  type PressableProps,
  type ViewStyle,
} from "react-native";

import { useTheme, type Theme } from "@/theme";

import { Icon, type IconName } from "./Icon";
import { BUTTON_PRESS_SCALE, ScalePressable } from "./press";
import { hitSlopFor } from "./rules";
import { Text } from "./Text";

/** The website's button variants and sizes (frontend/src/components/ui/button.tsx). */
export type ButtonVariant = "primary" | "outline" | "secondary" | "subtle" | "ghost" | "whatsapp";
export type ButtonSize = "sm" | "md" | "lg" | "xl" | "icon";

export interface ButtonProps extends Omit<PressableProps, "children" | "style"> {
  label?: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  /** Icon after the label (a chevron). */
  iconEnd?: IconName;
  loading?: boolean;
  /** Full width of its parent. */
  block?: boolean;
  style?: ViewStyle;
  /** A light tap on press (the main actions); off for list taps. */
  haptic?: boolean;
}

const HEIGHT: Record<ButtonSize, number> = { sm: 34, md: 42, lg: 48, xl: 60, icon: 44 };
/** sm and md are drawn smaller than the 44 px tap target: their touch area grows, not the look. */
const SLOP = {
  sm: hitSlopFor(HEIGHT.sm),
  md: hitSlopFor(HEIGHT.md),
  lg: undefined,
  xl: undefined,
  icon: undefined,
} satisfies Record<ButtonSize, ReturnType<typeof hitSlopFor>>;
const FONT: Record<ButtonSize, number> = { sm: 13, md: 14.5, lg: 15, xl: 18, icon: 14 };

function look(theme: Theme, variant: ButtonVariant) {
  const c = theme.colors;
  switch (variant) {
    case "primary":
      return { bg: c.red, border: c.red, fg: c.onRed, tone: "onRed" as const };
    case "outline":
      return { bg: "transparent", border: c.lineHi, fg: c.text, tone: "text" as const };
    case "secondary":
      return { bg: c.panel2, border: c.lineHi, fg: c.text, tone: "text" as const };
    case "subtle":
      return { bg: "transparent", border: c.line, fg: c.muted, tone: "muted" as const };
    case "ghost":
      return { bg: "transparent", border: "transparent", fg: c.text, tone: "text" as const };
    case "whatsapp":
      return { bg: c.whatsapp, border: c.whatsapp, fg: c.onRed, tone: "onRed" as const };
  }
}

export function Button({
  label,
  variant = "primary",
  size = "md",
  icon,
  iconEnd,
  loading = false,
  block = false,
  disabled,
  haptic = true,
  style,
  onPress,
  ...rest
}: ButtonProps) {
  const theme = useTheme();
  const l = look(theme, variant);
  const off = disabled || loading;
  return (
    // it shrinks a little under the finger (press.tsx), as every pressable surface
    <ScalePressable
      pressScale={BUTTON_PRESS_SCALE}
      accessibilityRole="button"
      aria-disabled={!!off}
      aria-busy={loading}
      disabled={off}
      hitSlop={SLOP[size]}
      onPress={(e) => {
        if (haptic && Platform.OS !== "web")
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress?.(e);
      }}
      style={({ pressed }) => [
        {
          height: HEIGHT[size],
          minWidth: size === "icon" ? HEIGHT.icon : undefined,
          paddingHorizontal: size === "icon" ? 0 : size === "sm" ? 12 : size === "xl" ? 28 : 16,
          borderRadius: size === "xl" ? theme.radii.lg : theme.radii.md,
          borderWidth: 1,
          borderColor: l.border,
          backgroundColor: pressed && variant !== "primary" ? theme.colors.panel2 : l.bg,
          opacity: off ? 0.5 : pressed && variant === "primary" ? 0.88 : 1,
          alignSelf: block ? "stretch" : "flex-start",
          alignItems: "center",
          justifyContent: "center",
        },
        style,
      ]}
      {...rest}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        {loading ? (
          <ActivityIndicator size="small" color={l.fg} />
        ) : icon ? (
          <Icon name={icon} size={size === "sm" ? 15 : 17} color={l.fg} />
        ) : null}
        {label ? (
          <Text
            face={size === "xl" ? "display" : "sans"}
            weight={size === "sm" ? 600 : 700}
            size={FONT[size]}
            tone={l.tone}
            numberOfLines={1}
          >
            {label}
          </Text>
        ) : null}
        {iconEnd && !loading ? <Icon name={iconEnd} size={15} color={l.fg} /> : null}
      </View>
    </ScalePressable>
  );
}
