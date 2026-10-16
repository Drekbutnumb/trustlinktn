import Svg, { Circle, Polygon, Rect } from "react-native-svg";

import { useTheme } from "@/theme";

/**
 * The Tunisian flag exactly as the website draws it (300 x 200, corners rounded like `--r-bar`),
 * 3:2, in the theme's flag red (`red`) and its white (`onRed`). Decorative: the "+216" box or the
 * wordmark next to it already says it.
 */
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
