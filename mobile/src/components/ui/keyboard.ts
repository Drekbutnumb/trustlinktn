import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import {
  Keyboard,
  Platform,
  TextInput,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollView,
  type View,
} from "react-native";

import { fieldScrollTarget } from "./rules";

export const KEYBOARD_BEHAVIOR = "padding" as const;

const ios = Platform.OS === "ios";
const web = Platform.OS === "web";

export function useKeyboardShown(): boolean {
  const [shown, setShown] = useState(() => !web && Keyboard.isVisible());
  useEffect(() => {
    if (web) return;
    const subs = [
      Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", () => setShown(true)),
      Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setShown(false)),
    ];
    return () => subs.forEach((s) => s.remove());
  }, []);
  return shown;
}

export interface FieldInView {
  innerRef: RefObject<View | null>;
  onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onLayout: (e: LayoutChangeEvent) => void;
  scrollEventThrottle: number | undefined;
}

export function useFieldInView(
  scroll: RefObject<ScrollView | null>,
  animated: boolean,
): FieldInView {
  const innerRef = useRef<View | null>(null);
  const offset = useRef(0);
  const height = useRef(0);

  useEffect(() => {
    if (!ios) return;
    const sub = Keyboard.addListener("keyboardDidShow", () => {
      const view = scroll.current;
      const inner = innerRef.current;
      const input = TextInput.State.currentlyFocusedInput() as ReturnType<
        typeof TextInput.State.currentlyFocusedInput
      > | null;
      if (!view || !inner || !input) return;
      try {
        input.measureLayout(
          inner,
          (_x, y, _w, h) => {
            const to = fieldScrollTarget(
              { y, height: h },
              { offset: offset.current, height: height.current },
            );
            if (to !== null) view.scrollTo({ y: to, animated });
          },
          () => {},
        );
      } catch {}
    });
    return () => sub.remove();
  }, [scroll, animated]);

  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    offset.current = e.nativeEvent.contentOffset.y;
  }, []);
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    height.current = e.nativeEvent.layout.height;
  }, []);

  return { innerRef, onScroll, onLayout, scrollEventThrottle: ios ? 32 : undefined };
}
