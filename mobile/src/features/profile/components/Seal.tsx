import { useEffect, useId, useState } from "react";
import { Animated, Easing, View } from "react-native";
import Svg, { Circle, Defs, Path, Text as SvgText, TextPath } from "react-native-svg";

import { Icon } from "@/components/ui";
import { useAppLocale } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";
import { fontFamily } from "@/theme/fonts";

/**
 * The round seal of the drawings (the website's `components/brand/Seal.tsx`, on the phone): a
 * dotted rim, the words turning slowly on a circle, a disc with the tick, stamped in. Decorative:
 * the title next to it says the same thing. Still when the reader asked for less motion.
 */
export function Seal({
  size,
  text,
  tone = "green",
}: {
  size: number;
  text: string;
  tone?: keyof ThemeColors;
}) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const arc = `seal-arc-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const c = t.colors[tone];
  const [spin] = useState(() => new Animated.Value(0));
  const [stamp] = useState(() => new Animated.Value(t.reducedMotion ? 1 : 0));

  useEffect(() => {
    if (t.reducedMotion) {
      stamp.setValue(1);
      return;
    }
    Animated.timing(stamp, {
      toValue: 1,
      duration: 600,
      easing: Easing.bezier(0.2, 1.5, 0.4, 1),
      useNativeDriver: true,
    }).start();
    const loop = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 50000,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    );
    loop.start();
    return () => loop.stop();
  }, [spin, stamp, t.reducedMotion]);

  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] });
  const stampScale = stamp.interpolate({ inputRange: [0, 1], outputRange: [1.9, 1] });
  const stampRotate = stamp.interpolate({ inputRange: [0, 1], outputRange: ["-18deg", "-6deg"] });
  const stampOpacity = stamp.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 1, 1] });

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        opacity: stampOpacity,
        transform: [{ scale: stampScale }, { rotate: stampRotate }],
      }}
    >
      <Svg width={size} height={size} viewBox="0 0 120 120" style={{ position: "absolute" }}>
        <Circle
          cx={60}
          cy={60}
          r={58}
          fill="none"
          stroke={c}
          strokeWidth={1}
          strokeDasharray="1.5 4.2"
          opacity={0.8}
        />
        <Circle cx={60} cy={60} r={38} fill={c} opacity={0.15} />
        <Circle cx={60} cy={60} r={38} fill="none" stroke={c} strokeWidth={1.8} />
        <Path
          d="M5 12.5l4.5 4.5L19 7.5"
          transform="translate(40 40) scale(1.667)"
          fill="none"
          stroke={c}
          strokeWidth={2.1}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
      <Animated.View
        style={{ position: "absolute", width: size, height: size, transform: [{ rotate }] }}
      >
        <View style={{ width: size, height: size }}>
          <Svg width={size} height={size} viewBox="0 0 120 120">
            <Defs>
              <Path id={arc} d="M60 60m-49 0a49 49 0 1 1 98 0a49 49 0 1 1-98 0" />
            </Defs>
            <SvgText
              fill={c}
              fontSize={7.4}
              fontWeight="700"
              letterSpacing={2.3}
              fontFamily={fontFamily("mono", 700, rtl)}
            >
              <TextPath href={`#${arc}`}>{text}</TextPath>
            </SvgText>
          </Svg>
        </View>
      </Animated.View>
    </Animated.View>
  );
}

/** The seal of a limited account: a warning disc instead of the tick (the website's `sealOff`). */
export function SealOff({ size }: { size: number }) {
  const t = useTheme();
  const c = t.colors.warnText;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        borderWidth: 2,
        borderColor: c,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: t.colors.warnBg,
      }}
    >
      <Icon name="alert" size={size * 0.5} tone="warnText" strokeWidth={2.6} />
    </View>
  );
}
