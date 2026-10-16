import { View } from "react-native";
import Svg, { Circle, Path, Rect } from "react-native-svg";

import { useAppLocale } from "@/lib/i18n";

import { useTheme, type ThemeColors } from "@/theme";

import { iconShape, type IconName } from "./icons";

export interface IconProps {
  name: IconName;
  size?: number;
  /** A colour token; default `text`. Or a raw colour from the theme (`color`). */
  tone?: keyof ThemeColors;
  color?: string;
  strokeWidth?: number;
  /** Filled icons (the star of a review). */
  fill?: boolean;
  /** Mirror in Arabic (arrows, chevrons that point "forward"). */
  flipRtl?: boolean;
}

/** The website's 24 x 24 stroke icons (src/components/ui/icons.ts, synced), in a theme colour. */
export function Icon({
  name,
  size = 18,
  tone = "text",
  color,
  strokeWidth = 2,
  fill = false,
  flipRtl = false,
}: IconProps) {
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const svg = (
    <IconSvg
      name={name}
      size={size}
      color={color ?? theme.colors[tone]}
      strokeWidth={strokeWidth}
      fill={fill}
    />
  );
  return flipRtl && rtl ? <View style={{ transform: [{ scaleX: -1 }] }}>{svg}</View> : svg;
}

function IconSvg({
  name,
  size,
  color,
  strokeWidth,
  fill,
}: {
  name: IconName;
  size: number;
  color: string;
  strokeWidth: number;
  fill: boolean;
}) {
  const c = color;
  const shape = iconShape(name);
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={fill ? c : "none"}
      stroke={c}
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {shape.d ? <Path d={shape.d} /> : null}
      {shape.circles?.map((ci, i) => (
        <Circle key={`c${i}`} cx={ci.cx} cy={ci.cy} r={ci.r} />
      ))}
      {shape.rects?.map((r, i) => (
        <Rect key={`r${i}`} x={r.x} y={r.y} width={r.width} height={r.height} rx={r.rx} />
      ))}
    </Svg>
  );
}

export type { IconName };
