/**
 * The keyboard on the phone, once for the kit (Screen, the "Ma boutique" frame, Sheet):
 *
 * - `KEYBOARD_BEHAVIOR`: a KeyboardAvoidingView pads itself on both platforms. Expo SDK 57 draws
 *   edge to edge on Android, so the window is no longer resized under the keyboard and Android
 *   needs the same padding as iOS (the footer then rides on the keyboard).
 * - `useKeyboardShown()`: the keyboard is up (the footer drops its bottom safe area meanwhile).
 * - `useFieldInView()`: on iOS a scroll view does not bring a focused field above the keyboard by
 *   itself (Android does, when the view shrinks): once the keyboard is up, scroll the field into the
 *   space left. Only fields inside that scroll view (a sheet's field is measured and left alone).
 *
 * The browser preview has no keyboard events: everything here is quiet there.
 */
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

/** The keyboard is up (iOS: as it starts to rise; Android: once it is shown). */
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
  /** Give to the ScrollView's `innerViewRef` (the fields are measured against it). */
  innerRef: RefObject<View | null>;
  onScroll: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onLayout: (e: LayoutChangeEvent) => void;
  /** How often `onScroll` reports (iOS only needs the offset; elsewhere nothing is listened to). */
  scrollEventThrottle: number | undefined;
}

/** iOS: scroll the focused field of this scroll view above the keyboard once it is up. */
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
        // Fails (onFail) when the field is not inside this scroll view.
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
      } catch {
        // a field that went away meanwhile: nothing to show
      }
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
