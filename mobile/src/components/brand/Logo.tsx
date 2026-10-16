import { View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";

import { Text } from "@/components/ui/Text";
import { useTheme } from "@/theme";

import { TunisiaFlag } from "./TunisiaFlag";

/**
 * The two-links mark (the website's `LogoMark`): a red link and a link in the text colour.
 * Decorative; the wordmark or the button around it carries the name.
 */
export function LogoMark({
  size = 22,
  strokeWidth = 2.8,
}: {
  size?: number;
  strokeWidth?: number;
}) {
  const t = useTheme();
  return (
    <Svg width={size} height={size} viewBox="0 0 34 34" fill="none">
      <Rect
        x={2}
        y={9}
        width={18}
        height={16}
        rx={8}
        stroke={t.colors.red}
        strokeWidth={strokeWidth}
      />
      <Rect
        x={14}
        y={9}
        width={18}
        height={16}
        rx={8}
        stroke={t.colors.text}
        strokeWidth={strokeWidth}
      />
    </Svg>
  );
}

/** "TrustLink" + red "TN" + the flag (the website's Logo, without its mark). */
export function Wordmark({ size = 19, flag = 18 }: { size?: number; flag?: number }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }} accessibilityRole="header">
      <Text face="display" weight={700} size={size} style={{ writingDirection: "ltr" }}>
        TrustLink
        <Text face="display" weight={700} size={size} tone="redText">
          TN
        </Text>
      </Text>
      <TunisiaFlag width={flag} />
    </View>
  );
}

const CRESCENT = "M168 60a92 92 0 1 0 0 180a74 74 0 1 1 0-180z";

/**
 * The crescent of the sign-in drawing: alone (the pale one in a corner, the theme button) or with
 * its ring (the big faint one behind the card). `mirror` turns it for Arabic, as the website does.
 */
export function Crescent({
  size,
  fill,
  fillOpacity,
  ring,
  ringOpacity = 0.07,
  mirror = false,
}: {
  size: number;
  /** A theme colour (`t.colors.text`). */
  fill: string;
  fillOpacity: number;
  ring?: string;
  ringOpacity?: number;
  mirror?: boolean;
}) {
  return (
    <View pointerEvents="none" style={mirror ? { transform: [{ scaleX: -1 }] } : undefined}>
      <Svg width={size} height={size} viewBox="0 0 300 300">
        {ring ? (
          <Circle
            cx={150}
            cy={150}
            r={118}
            fill="none"
            stroke={ring}
            strokeOpacity={ringOpacity}
            strokeWidth={1.2}
          />
        ) : null}
        <Path d={CRESCENT} fill={fill} fillOpacity={fillOpacity} />
      </Svg>
    </View>
  );
}
