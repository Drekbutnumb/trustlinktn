import { type ReactNode } from "react";
import { Pressable, View, type StyleProp, type TextStyle } from "react-native";

import { useTheme, type ThemeColors } from "@/theme";

import { Text } from "./Text";

export interface KickerProps {
  children: ReactNode;
  tone?: keyof ThemeColors;
  color?: string;
  style?: StyleProp<TextStyle>;
  header?: boolean;
  numberOfLines?: number;
}

export function Kicker({
  children,
  tone = "text",
  color,
  style,
  header = false,
  numberOfLines,
}: KickerProps) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flexShrink: 1 }}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no"
        style={{ width: 3, height: 11, borderRadius: 1, backgroundColor: t.colors.red }}
      />
      <Text
        caps
        size={11.5}
        weight={700}
        tone={tone}
        numberOfLines={numberOfLines}
        accessibilityRole={header ? "header" : undefined}
        style={[{ flexShrink: 1 }, color ? { color } : null, style]}
      >
        {children}
      </Text>
    </View>
  );
}

export interface SectionLabelProps {
  children: ReactNode;
  tone?: keyof ThemeColors;
  dot?: keyof ThemeColors;
  dotShape?: "round" | "square";
  end?: ReactNode;
  action?: string;
  onAction?: () => void;
}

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
