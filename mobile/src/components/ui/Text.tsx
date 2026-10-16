import { Text as RNText, type TextProps as RNTextProps, type TextStyle } from "react-native";

import { useAppLocale } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";
import { fontFamily, type FontFace, type FontWeight } from "@/theme/fonts";

export interface TextProps extends RNTextProps {
  /** display = Space Grotesk (titles, numbers), sans = IBM Plex Sans, mono = JetBrains Mono. */
  face?: FontFace;
  weight?: FontWeight;
  size?: number;
  /** A colour token (text, muted, faint, redText, green, warnText, onRed...). */
  tone?: keyof ThemeColors;
  align?: TextStyle["textAlign"];
  /** Small mono capitals with tracking, like the website's section labels. */
  caps?: boolean;
  lineHeight?: number;
}

/** Every text of the app: the website's faces, the theme's colours, Arabic in its own face. */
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
          fontFamily: fontFamily(caps ? "mono" : face, weight, rtl),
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

/** A section's small mono label ("VOS ÉCHÉANCES", "MES LITIGES"). */
export function Label(props: Omit<TextProps, "caps">) {
  return <Text tone="muted" weight={500} caps {...props} />;
}

/** A screen or card title in the display face. */
export function Title({ size = 22, weight = 700, ...props }: TextProps) {
  return <Text face="display" size={size} weight={weight} {...props} />;
}
