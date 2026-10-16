/**
 * Screens changing (the motion language: `motion.ts`), set once in the layouts:
 *
 * - `useStackMotion()` (the stacks' `screenOptions`): a pushed screen slides in from the end side
 *   (from the left in Arabic) and the screen under it drifts a third away: on Android the
 *   iOS-like push of react-native-screens (`ios_from_right` / `ios_from_left`, 200 ms), on iOS the
 *   phone's own push with its swipe back; `"fade"` for the screens that replace each other in
 *   place ("Ma boutique"'s tabs). A screen replacing another arrives as a push. The navigator's
 *   ground is the theme's (no white frame between two screens in dark mode).
 * - `MODAL_SCREEN`: a route that is a window (a close cross, not a back arrow: the claim window)
 *   rises from the bottom.
 * - `useTabMotion()` (the tabs' `screenOptions`): a tab switch is a quick crossfade.
 * - `ScreenEnter` (the stacks' `screenLayout`): the browser build has no native transition; there
 *   a pushed screen fades in sliding a little from the end side, a screen come back to from its
 *   start side. On the phone it draws nothing of its own.
 *
 * Reduced motion: no transition at all (Android's "Supprimer les animations" also removes the
 * phone's own).
 */
import type { NativeStackNavigationOptions } from "expo-router";
import type { BottomTabNavigationOptions } from "expo-router/tabs";
import { useLayoutEffect, useRef, useState, type ReactElement } from "react";
import { Animated, Platform } from "react-native";

import { useAppLocale } from "@/lib/i18n";
import { durations } from "@/shared/tokens";
import { useTheme } from "@/theme";

import { animatedCurve, animatedSpring, CURVES, FADES, SPRINGS, TRAVEL } from "./motion";

/** `push`: from the end side; `fade`: in place; `rise`: from the bottom (a window's route). */
export type StackMotion = "push" | "fade" | "rise";

/** The stacks' screen options: the push (or the fade) of the motion language. */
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
    // iOS: the length of a fade or a rise (the push keeps the phone's own)
    animationDuration: kind === "rise" ? durations.drawer : FADES.tab,
    animationTypeForReplace: "push",
    gestureEnabled: true,
  };
}

/** A route that is a window (a close cross): it rises from the bottom and goes back down. */
export function useModalScreenMotion(): NativeStackNavigationOptions {
  const { animation, animationDuration } = useStackMotion("rise");
  return {
    animation,
    animationDuration,
    // iOS: a swipe down closes it, as it came
    gestureDirection: "vertical",
  };
}

/**
 * A tab switch fades through: the tab left goes first, the tab chosen comes in as it finishes,
 * rising a little (the website's page change); the two barely overlap: no double picture.
 * `progress` is 0 for the tab shown, ±1 for the others.
 */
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

/** The tabs' screen options: a quick fade between two tabs. */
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

/**
 * Around each screen of a stack (`screenLayout`). In the browser build: a pushed screen fades in
 * from the end side, a screen come back to from the start side (`fade`: no slide, `rise`: from
 * the bottom); the first screen of a stack arrives as it is. On the phone: nothing (the native
 * transition does it).
 */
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
  // the first screen of the stack (the page loading, a screen replacing it) arrives as it is
  const [pushed] = useState(
    () => navigation.getState().routes.findIndex((r) => r.key === route.key) > 0,
  );
  // 0: arriving .. 1: in place
  const [shown] = useState(() => new Animated.Value(pushed && !reduced ? 0 : 1));
  // 1: from the end side (a push), -1: from the start side (coming back)
  const [from] = useState(() => new Animated.Value(1));
  const focused = useRef<boolean | null>(null);

  // before the browser paints: a screen that just got the focus starts from its offset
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
  // 1 while arriving .. 0 in place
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
