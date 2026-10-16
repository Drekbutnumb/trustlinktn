/**
 * Content replacing its skeletons (the motion language: `motion.ts`). When a screen or a list
 * first gets what it was loading, what replaces the skeletons fades in, rising a few pixels; once,
 * never as a cascade, and never what was there from the start (a screen opened again, data kept)
 * nor what a list draws later as it scrolls. Reduced motion: it simply appears.
 *
 *   const fresh = useReveal(!loading);
 *   <FadeIn active={fresh}>{content}</FadeIn>            // a screen's content
 *   renderItem={({ item }) => <FadeIn active={fresh}><Row item={item} /></FadeIn>}  // a list's rows
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Animated, Platform, type StyleProp, type ViewStyle } from "react-native";

import { useTheme } from "@/theme";

import { animatedCurve, CURVES, FADES, TRAVEL } from "./motion";

const NATIVE = Platform.OS !== "web";
/** How long after the first content arrived rows still fade in as they mount (ms). */
const FRESH_FOR = 600;

type Phase = "waiting" | "fresh" | "settled";

/**
 * `true` just after the content first replaced its placeholder (`ready` became true after being
 * false during this mount), for a moment: what mounts then fades in. Never under reduced motion.
 */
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

/**
 * Fades its content in when it mounts while `active` (see `useReveal`); otherwise draws it at once.
 * One view around the content: give it the layout the content needs (`style`, e.g. a gap).
 */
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
