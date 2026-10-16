/**
 * Press feedback, once for the whole app: a pressable surface (Card, Chip, ListRow, OptionRow,
 * Pill, the raised tab) shrinks a little under the finger and comes back when it is let go. Never
 * when the reader asked for less motion (the theme's `reducedMotion`): then it stays still.
 */
import { useCallback, useState } from "react";
import {
  Animated,
  Easing,
  Platform,
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { useTheme } from "@/theme";

/** How small a pressed surface gets. */
export const PRESS_SCALE = 0.97;

const NATIVE = Platform.OS !== "web";
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export interface PressScale {
  /** The transform to put on the pressed view. */
  style: { transform: { scale: Animated.Value }[] };
  onPressIn: () => void;
  onPressOut: () => void;
}

/** The shrink of a pressed view (`to` = its size while pressed); still under reduced motion. */
export function usePressScale(to: number = PRESS_SCALE): PressScale {
  const t = useTheme();
  const [scale] = useState(() => new Animated.Value(1));
  const still = t.reducedMotion;
  const go = useCallback(
    (value: number) => {
      if (still) {
        scale.setValue(1);
        return;
      }
      Animated.timing(scale, {
        toValue: value,
        duration: t.durations.fast,
        easing: Easing.out(Easing.quad),
        useNativeDriver: NATIVE,
      }).start();
    },
    [scale, still, t.durations.fast],
  );
  return {
    style: { transform: [{ scale }] },
    onPressIn: useCallback(() => go(to), [go, to]),
    onPressOut: useCallback(() => go(1), [go]),
  };
}

export interface ScalePressableProps extends Omit<PressableProps, "style"> {
  /** As Pressable's: a style, or a function of the pressed state. */
  style?: StyleProp<ViewStyle> | ((state: PressableStateCallbackType) => StyleProp<ViewStyle>);
  /** The size while pressed (default `PRESS_SCALE`). */
  pressScale?: number;
}

/** A Pressable that shrinks while pressed (see `usePressScale`); the rest is Pressable's. */
export function ScalePressable({
  style,
  pressScale = PRESS_SCALE,
  onPressIn,
  onPressOut,
  ...rest
}: ScalePressableProps) {
  const press = usePressScale(pressScale);
  const [pressed, setPressed] = useState(false);
  const own =
    typeof style === "function" ? style({ pressed, hovered: false } as never) : (style ?? null);
  return (
    <AnimatedPressable
      {...rest}
      onPressIn={(e: GestureResponderEvent) => {
        setPressed(true);
        press.onPressIn();
        onPressIn?.(e);
      }}
      onPressOut={(e: GestureResponderEvent) => {
        setPressed(false);
        press.onPressOut();
        onPressOut?.(e);
      }}
      style={[own, press.style]}
    />
  );
}
