/**
 * The website's brand pieces this screen draws (frontend/src/components/brand: TunisiaFlag,
 * the wordmark; the sign-in page's crescent), in the theme's colours: the flag red is the
 * `red` token, its white is `onRed`.
 */
import { View } from "react-native";
import Svg, { Circle, Path, Polygon, Rect } from "react-native-svg";

import { Text } from "@/components/ui";
import { useTheme } from "@/theme";

/** The Tunisian flag, 3:2, decorative (the "+216" box, the wordmark); its parents hide it from readers. */
export function TunisiaFlag({ width = 20 }: { width?: number }) {
  const t = useTheme();
  const red = t.colors.red;
  const white = t.colors.onRed;
  return (
    <Svg width={width} height={Math.round((width * 2) / 3)} viewBox="0 0 300 200">
      <Rect width={300} height={200} fill={red} rx={14} />
      <Circle cx={150} cy={100} r={50} fill={white} />
      <Circle cx={150} cy={100} r={38} fill={red} />
      <Circle cx={160} cy={100} r={30} fill={white} />
      <Polygon
        points="164,84 167.8,94.8 179.2,95.1 170.1,102 173.4,112.9 164,106.4 154.6,112.9 157.9,102 148.8,95.1 160.2,94.8"
        fill={red}
      />
    </Svg>
  );
}

const CRESCENT = "M168 60a92 92 0 1 0 0 180a74 74 0 1 1 0-180z";

/**
 * The crescent of the sign-in drawing: alone (the pale one in the card's corner) or with its
 * ring (the big faint one behind the card). `mirror` turns it for Arabic, as the website does.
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
          <Circle cx={150} cy={150} r={118} fill="none" stroke={ring} strokeOpacity={ringOpacity} strokeWidth={1.2} />
        ) : null}
        <Path d={CRESCENT} fill={fill} fillOpacity={fillOpacity} />
      </Svg>
    </View>
  );
}

/** "TrustLink" + red "TN" + the flag (the website's Logo, without its mark). */
export function Wordmark() {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }} accessibilityRole="header">
      <Text face="display" weight={700} size={19} style={{ writingDirection: "ltr" }}>
        TrustLink
        <Text face="display" weight={700} size={19} tone="redText">
          TN
        </Text>
      </Text>
      <TunisiaFlag width={18} />
    </View>
  );
}
