import { useState } from "react";
import { View, type ViewStyle } from "react-native";
import Svg, { Line } from "react-native-svg";

import { useTheme, type ThemeColors } from "@/theme";

/**
 * A dashed rule (the drawing's `border-dashed` lines of the record ticket). React Native draws a
 * dashed border on one side only unreliably, so the line is drawn: across (`vertical` false) or
 * down a cell's side.
 */
export function Dashed({
  vertical = false,
  tone = "lineHi",
  weight = 1.5,
  style,
}: {
  vertical?: boolean;
  tone?: keyof ThemeColors;
  weight?: number;
  style?: ViewStyle;
}) {
  const t = useTheme();
  const [len, setLen] = useState(0);
  return (
    <View
      pointerEvents="none"
      onLayout={(e) => setLen(vertical ? e.nativeEvent.layout.height : e.nativeEvent.layout.width)}
      style={[
        vertical
          ? { width: weight, alignSelf: "stretch" }
          : { height: weight, alignSelf: "stretch" },
        style,
      ]}
    >
      {len > 0 ? (
        <Svg width={vertical ? weight : len} height={vertical ? len : weight}>
          <Line
            x1={vertical ? weight / 2 : 0}
            y1={vertical ? 0 : weight / 2}
            x2={vertical ? weight / 2 : len}
            y2={vertical ? len : weight / 2}
            stroke={t.colors[tone]}
            strokeWidth={weight}
            strokeDasharray="5 4"
          />
        </Svg>
      ) : null}
    </View>
  );
}
