import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Platform, type StyleProp, type ViewStyle } from "react-native";

import { useTheme } from "@/theme";

import { animatedCurve, CURVES, FADES, TRAVEL } from "./motion";

const NATIVE = Platform.OS !== "web";
const FRESH_FOR = 600;

type Phase = "waiting" | "fresh" | "settled";

export function useReveal(ready: boolean): boolean {
  const t = useTheme();
  const [phase, setPhase] = useState<Phase>(ready ? "settled" : "waiting");
  if (ready && phase === "waiting") setPhase("fresh");
  useEffect(() => {
    if (phase !== "fresh") return;
    const timer = setTimeout(() => setPhase("settled"), FRESH_FOR);
    return () => clearTimeout(timer);
  }, [phase]);
  return phase === "fresh" && !t.reducedMotion;
}

export function FadeIn({
  active,
  style,
  children,
  testID,
}: {
  active: boolean;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
  testID?: string;
}) {
  const [shown] = useState(() => new Animated.Value(active ? 0 : 1));
  const started = useRef(false);
  useEffect(() => {
    if (!active || started.current) return;
    started.current = true;
    Animated.timing(shown, {
      toValue: 1,
      duration: FADES.reveal,
      easing: animatedCurve(CURVES.out),
      useNativeDriver: NATIVE,
    }).start();
  }, [active, shown]);
  return (
    <Animated.View
      testID={testID}
      style={[
        style,
        {
          opacity: shown,
          transform: [
            {
              translateY: shown.interpolate({
                inputRange: [0, 1],
                outputRange: [TRAVEL.reveal, 0],
              }),
            },
          ],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}
