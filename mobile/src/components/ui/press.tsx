import { useCallback, useState } from "react";
import {
  Animated,
  Platform,
  Pressable,
  type GestureResponderEvent,
  type PressableProps,
  type PressableStateCallbackType,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { useTheme } from "@/theme";

import { animatedSpring, SPRINGS } from "./motion";

export const PRESS_SCALE = 0.97;
export const BUTTON_PRESS_SCALE = 0.98;
export const ROW_PRESS_SCALE = 0.985;

const NATIVE = Platform.OS !== "web";
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const SPRING = animatedSpring(SPRINGS.press);

export interface PressScale {
  style: { transform: { scale: Animated.Value }[] };
  onPressIn: () => void;
  onPressOut: () => void;
}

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
      Animated.spring(scale, { ...SPRING, toValue: value, useNativeDriver: NATIVE }).start();
    },
    [scale, still],
  );
  return {
    style: { transform: [{ scale }] },
    onPressIn: useCallback(() => go(to), [go, to]),
    onPressOut: useCallback(() => go(1), [go]),
  };
}

export interface ScalePressableProps extends Omit<PressableProps, "style"> {
  style?: StyleProp<ViewStyle> | ((state: PressableStateCallbackType) => StyleProp<ViewStyle>);
  pressScale?: number;
}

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
