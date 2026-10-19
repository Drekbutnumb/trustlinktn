import type { NativeStackNavigationOptions } from "expo-router";
import type { BottomTabNavigationOptions } from "expo-router/tabs";
import { useLayoutEffect, useRef, useState, type ReactElement } from "react";
import { Animated, Platform } from "react-native";

import { useAppLocale } from "@/lib/i18n";
import { durations } from "@/shared/tokens";
import { useTheme } from "@/theme";

import { animatedCurve, animatedSpring, CURVES, FADES, SPRINGS, TRAVEL } from "./motion";

export type StackMotion = "push" | "fade" | "rise";

export function useStackMotion(kind: StackMotion = "push"): NativeStackNavigationOptions {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const animation: NativeStackNavigationOptions["animation"] = t.reducedMotion
    ? "none"
    : kind === "fade"
      ? "fade"
      : kind === "rise"
        ? "slide_from_bottom"
        : Platform.OS === "android"
          ? rtl
            ? "ios_from_left"
            : "ios_from_right"
          : "default";
  return {
    headerShown: false,
    contentStyle: { backgroundColor: t.colors.bg },
    animation,
    animationDuration: kind === "rise" ? durations.drawer : FADES.tab,
    animationTypeForReplace: "push",
    gestureEnabled: true,
  };
}

export function useModalScreenMotion(): NativeStackNavigationOptions {
  const { animation, animationDuration } = useStackMotion("rise");
  return {
    animation,
    animationDuration,
    gestureDirection: "vertical",
  };
}

const fadeThrough: NonNullable<BottomTabNavigationOptions["sceneStyleInterpolator"]> = ({
  current,
}) => ({
  sceneStyle: {
    opacity: current.progress.interpolate({
      inputRange: [-1, -0.55, 0, 0.55, 1],
      outputRange: [0, 0, 1, 0, 0],
    }),
    transform: [
      {
        translateY: current.progress.interpolate({
          inputRange: [-1, 0, 1],
          outputRange: [TRAVEL.tab, 0, TRAVEL.tab],
        }),
      },
    ],
  },
});

export function useTabMotion(): BottomTabNavigationOptions {
  const t = useTheme();
  return {
    headerShown: false,
    animation: t.reducedMotion ? "none" : "fade",
    sceneStyleInterpolator: fadeThrough,
    transitionSpec: {
      animation: "timing",
      config: { duration: FADES.tab, easing: animatedCurve(CURVES.out) },
    },
    sceneStyle: { backgroundColor: t.colors.bg },
  };
}

interface StackNavigation {
  isFocused: () => boolean;
  getState: () => { routes: readonly { key: string }[] };
}

export function ScreenEnter(props: {
  navigation: StackNavigation;
  route: { key: string };
  kind?: StackMotion;
  children: ReactElement;
}) {
  return Platform.OS === "web" ? <WebEnter {...props} /> : props.children;
}

const ENTER_SPRING = animatedSpring(SPRINGS.rise);

function WebEnter({
  navigation,
  route,
  kind = "push",
  children,
}: {
  navigation: StackNavigation;
  route: { key: string };
  kind?: StackMotion;
  children: ReactElement;
}) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const reduced = t.reducedMotion;
  const [pushed] = useState(
    () => navigation.getState().routes.findIndex((r) => r.key === route.key) > 0,
  );
  const [shown] = useState(() => new Animated.Value(pushed && !reduced ? 0 : 1));
  const [from] = useState(() => new Animated.Value(1));
  const focused = useRef<boolean | null>(null);

  useLayoutEffect(() => {
    const now = navigation.isFocused();
    const before = focused.current;
    focused.current = now;
    if (!now || before === true) return;
    if (reduced || (before === null && !pushed)) {
      shown.setValue(1);
      return;
    }
    from.setValue(before === null ? 1 : -1);
    shown.setValue(0);
    Animated.spring(shown, { ...ENTER_SPRING, toValue: 1, useNativeDriver: false }).start();
  });

  const side = rtl ? -1 : 1;
  const away = shown.interpolate({ inputRange: [0, 1], outputRange: [1, 0] });
  const transform =
    kind === "fade"
      ? []
      : kind === "rise"
        ? [{ translateY: Animated.multiply(away, TRAVEL.rise) }]
        : [{ translateX: Animated.multiply(Animated.multiply(from, side * TRAVEL.screen), away) }];
  return (
    <Animated.View
      style={{
        flex: 1,
        backgroundColor: t.colors.bg,
        opacity: shown.interpolate({ inputRange: [0, 0.6, 1], outputRange: [0, 1, 1] }),
        transform,
      }}
    >
      {children}
    </Animated.View>
  );
}
