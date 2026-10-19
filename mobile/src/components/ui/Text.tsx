import type { ReactNode } from "react";
import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from "react-native";

import { directionOf, useAppLocale } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";
import { familyFor, type FontFace, type FontWeight } from "@/theme/fonts";

export interface TextProps extends RNTextProps {
  face?: FontFace;
  weight?: FontWeight;
  size?: number;
  tone?: keyof ThemeColors;
  align?: TextStyle["textAlign"];
  caps?: boolean;
  lineHeight?: number;
}

export function Text({
  face = "sans",
  weight = 400,
  size = 15,
  tone = "text",
  align,
  caps = false,
  lineHeight,
  style,
  ...rest
}: TextProps) {
  const theme = useTheme();
  const { rtl } = useAppLocale();
  return (
    <RNText
      {...rest}
      style={[
        {
          fontFamily: familyFor(caps ? "mono" : face, weight, rtl, ownWords(rest.children)),
          fontSize: caps ? Math.min(size, 11) : size,
          lineHeight:
            lineHeight ??
            Math.round((caps ? Math.min(size, 11) : size) * (face === "display" ? 1.2 : 1.45)),
          color: theme.colors[tone],
          textAlign: align ?? "auto",
          writingDirection: rtl ? "rtl" : "ltr",
          ...(caps ? { textTransform: "uppercase", letterSpacing: 1.2 } : null),
        },
        style,
      ]}
    />
  );
}

export function ownWords(children: ReactNode): string | null {
  if (typeof children === "string" || typeof children === "number") return String(children);
  if (!Array.isArray(children)) return null;
  const words = children.filter((c) => typeof c === "string" || typeof c === "number").join("");
  return words || null;
}

export function OwnWords({
  words,
  style,
  ...props
}: Omit<TextProps, "children"> & { words: string }) {
  const direction = directionOf(words);
  return (
    <Text
      numberOfLines={1}
      {...props}
      style={[{ flexShrink: 1 }, direction ? { writingDirection: direction } : null, style]}
    >
      {words}
    </Text>
  );
}

export function Label(props: Omit<TextProps, "caps">) {
  return <Text tone="muted" weight={500} caps {...props} />;
}

export function Title({ size = 22, weight = 700, ...props }: TextProps) {
  return <Text face="display" size={size} weight={weight} {...props} />;
}
