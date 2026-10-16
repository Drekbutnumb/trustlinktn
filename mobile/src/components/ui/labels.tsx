/**
 * The small mono labels of the drawings, once for the whole app: the kicker over a block
 * (`.dp-k`, "BON DE COMMANDE") and the section label with its rule (`.dp-k` + `.dp-rule`), an
 * optional dot in the section's colour and an action at the end.
 */
import { type ReactNode } from "react";
import { Pressable, View, type StyleProp, type TextStyle } from "react-native";

import { useTheme, type ThemeColors } from "@/theme";

import { Text } from "./Text";

export interface KickerProps {
  children: ReactNode;
  /** A colour token (default `faint`). */
  tone?: keyof ThemeColors;
  /** A colour that is not a token (a store's own tint). */
  color?: string;
  style?: StyleProp<TextStyle>;
  /** Read as a heading (a section's name). */
  header?: boolean;
  numberOfLines?: number;
}

/** A block's small mono kicker in capitals ("À VOUS", "APPAREILS CONNECTÉS"). */
export function Kicker({
  children,
  tone = "faint",
  color,
  style,
  header = false,
  numberOfLines,
}: KickerProps) {
  return (
    <Text
      caps
      size={10.5}
      weight={600}
      tone={tone}
      numberOfLines={numberOfLines}
      accessibilityRole={header ? "header" : undefined}
      style={[color ? { color } : null, style]}
    >
      {children}
    </Text>
  );
}

export interface SectionLabelProps {
  children: ReactNode;
  /** A colour token for the words (default `muted`). */
  tone?: keyof ThemeColors;
  /** A dot in the section's colour before the words. */
  dot?: keyof ThemeColors;
  /** The dot's shape: round, or a small square (the store page's blocks). */
  dotShape?: "round" | "square";
  /** At the end, after the rule (a count, a link). */
  end?: ReactNode;
  /** A text action at the end ("Tout voir ›"). */
  action?: string;
  onAction?: () => void;
}

/** A section's label: the dot, the mono capitals, the rule to the end, an action. */
export function SectionLabel({
  children,
  tone = "muted",
  dot,
  dotShape = "round",
  end,
  action,
  onAction,
}: SectionLabelProps) {
  const t = useTheme();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        minHeight: action ? 28 : undefined,
      }}
    >
      {dot ? (
        <View
          style={{
            width: 7,
            height: 7,
            borderRadius: dotShape === "square" ? 2 : 4,
            backgroundColor: t.colors[dot],
          }}
        />
      ) : null}
      <Kicker tone={tone} header>
        {children}
      </Kicker>
      <View style={{ flex: 1, height: 1, backgroundColor: t.colors.line }} />
      {end}
      {action ? (
        <Pressable
          accessibilityRole="button"
          onPress={onAction}
          hitSlop={{ top: 13, bottom: 13, left: 10, right: 10 }}
        >
          <Text size={13} weight={700}>
            {action} ›
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
