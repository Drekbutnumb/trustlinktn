import { useEffect, useState } from "react";
import { Animated, Platform, StyleSheet, View, type ColorValue } from "react-native";

import { useAppLocale } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { animatedCurve, CURVES, type Bezier } from "./motion";

const NATIVE = Platform.OS !== "web";
const LINEAR: Bezier = [0, 0, 1, 1];

export interface ProgressFillProps {
  value: number;
  from?: number;
  color: ColorValue;
  radius?: number;
  duration?: number;
  linear?: boolean;
  testID?: string;
}

export function ProgressFill({
  value,
  from,
  color,
  radius = 0,
  duration = 450,
  linear = false,
  testID,
}: ProgressFillProps) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const [width, setWidth] = useState(0);
  const [shown] = useState(() => new Animated.Value(from ?? value));
  useEffect(() => {
    if (t.reducedMotion || duration <= 0) {
      shown.setValue(value);
      return;
    }
    const anim = Animated.timing(shown, {
      toValue: value,
      duration,
      easing: animatedCurve(linear ? LINEAR : CURVES.out),
      useNativeDriver: NATIVE,
    });
    anim.start();
    return () => anim.stop();
  }, [value, duration, linear, shown, t.reducedMotion]);
  const away = (rtl ? 1 : -1) * width;
  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      <Animated.View
        testID={testID}
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          start: 0,
          end: 0,
          borderRadius: radius,
          backgroundColor: color,
          opacity: width > 0 ? 1 : 0,
          transform: [
            {
              translateX: shown.interpolate({
                inputRange: [0, 1],
                outputRange: [away, 0],
                extrapolate: "clamp",
              }),
            },
          ],
        }}
      />
    </View>
  );
}
