/**
 * The proof viewer's phone touch (app only: the website's viewer has prev / next and "Comparer
 * avec"): pinch or double tap to zoom into a proof, drag to move around the zoomed proof, swipe
 * sideways to the previous / next proof. The frame stays still and clips; only its content moves.
 * Reduced motion: no animation, the proof jumps to its place and does not follow a swipe.
 *
 * The parent gives the frame a `key` per proof (and per version), so a new proof starts unzoomed.
 */
import { useMemo, useState, type ReactNode } from "react";
import { Pressable, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { Icon } from "@/components/ui";
import { useAppLocale } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { withAlpha } from "../logic";
import {
  clampPan,
  clampScale,
  focusPan,
  isZoomed,
  pinchPan,
  swipeStep,
  ZOOM,
} from "../zoom";

export function ZoomFrame({
  children,
  overlay,
  onSwipe,
  label,
  hint,
  resetLabel,
  style,
  testID,
}: {
  /** What zooms (the proof's picture). */
  children: ReactNode;
  /** What stays put over the frame (the P{n} and "masqué" badges). */
  overlay?: ReactNode;
  /** A sideways swipe on the unzoomed proof: 1 the next proof, -1 the previous one. */
  onSwipe?: (step: 1 | -1) => void;
  /** The proof's accessible name (the picture's alt). */
  label: string;
  hint: string;
  resetLabel: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const theme = useTheme();
  const c = theme.colors;
  const { rtl } = useAppLocale();
  const reduced = theme.reducedMotion;
  const duration = theme.durations.fast;

  const width = useSharedValue(0);
  const height = useSharedValue(0);
  const scale = useSharedValue(1);
  const panX = useSharedValue(0);
  const panY = useSharedValue(0);
  // where the running gesture started
  const startScale = useSharedValue(1);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const focalX = useSharedValue(0);
  const focalY = useSharedValue(0);
  const [zoomed, setZoomed] = useState(false);

  // The pan does two jobs: it moves a zoomed proof, it swipes an unzoomed one.
  useAnimatedReaction(
    () => isZoomed(scale.get()),
    (now, before) => {
      if (now !== before) scheduleOnRN(setZoomed, now);
    },
  );

  const gesture = useMemo(() => {
    const settle = (value: SharedValue<number>, to: number) => {
      "worklet";
      value.set(reduced ? to : withTiming(to, { duration }));
    };
    const unzoom = () => {
      "worklet";
      settle(scale, 1);
      settle(panX, 0);
      settle(panY, 0);
    };

    const pinch = Gesture.Pinch()
      .onStart((e) => {
        "worklet";
        startScale.set(scale.get());
        startX.set(panX.get());
        startY.set(panY.get());
        focalX.set(e.focalX);
        focalY.set(e.focalY);
      })
      .onUpdate((e) => {
        "worklet";
        const s = clampScale(startScale.get() * e.scale);
        scale.set(s);
        panX.set(pinchPan(startX.get(), startScale.get(), s, focalX.get(), e.focalX, width.get()));
        panY.set(pinchPan(startY.get(), startScale.get(), s, focalY.get(), e.focalY, height.get()));
      })
      .onEnd(() => {
        "worklet";
        if (!isZoomed(scale.get())) unzoom();
      });

    const pan = zoomed
      ? Gesture.Pan()
          .maxPointers(1)
          .minDistance(2)
          .onStart(() => {
            "worklet";
            startX.set(panX.get());
            startY.set(panY.get());
          })
          .onUpdate((e) => {
            "worklet";
            const s = scale.get();
            panX.set(clampPan(startX.get() + e.translationX, width.get(), s));
            panY.set(clampPan(startY.get() + e.translationY, height.get(), s));
          })
      : Gesture.Pan()
          .enabled(onSwipe !== undefined)
          .maxPointers(1)
          // sideways only: an up / down drag still scrolls the sheet
          .activeOffsetX([-12, 12])
          .failOffsetY([-12, 12])
          .onUpdate((e) => {
            "worklet";
            if (!reduced) panX.set(e.translationX * ZOOM.follow);
          })
          .onEnd((e) => {
            "worklet";
            const step = swipeStep(e.translationX, e.velocityX, width.get(), rtl);
            if (step !== 0 && onSwipe) scheduleOnRN(onSwipe, step);
            settle(panX, 0);
          });

    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .onEnd((e, success) => {
        "worklet";
        if (!success) return;
        if (isZoomed(scale.get())) {
          unzoom();
          return;
        }
        settle(scale, ZOOM.double);
        settle(panX, focusPan(e.x, width.get(), ZOOM.double));
        settle(panY, focusPan(e.y, height.get(), ZOOM.double));
      });

    return Gesture.Race(doubleTap, Gesture.Simultaneous(pinch, pan));
  }, [
    zoomed,
    onSwipe,
    rtl,
    reduced,
    duration,
    scale,
    panX,
    panY,
    startScale,
    startX,
    startY,
    focalX,
    focalY,
    width,
    height,
  ]);

  const moved = useAnimatedStyle(() => ({
    transform: [{ translateX: panX.get() }, { translateY: panY.get() }, { scale: scale.get() }],
  }));

  const measure = (e: LayoutChangeEvent) => {
    width.set(e.nativeEvent.layout.width);
    height.set(e.nativeEvent.layout.height);
  };

  const reset = () => {
    const to = (value: SharedValue<number>, end: number) =>
      value.set(reduced ? end : withTiming(end, { duration }));
    to(scale, 1);
    to(panX, 0);
    to(panY, 0);
  };

  return (
    // A sheet is a modal: on Android it needs its own root for the gestures.
    <GestureHandlerRootView style={[{ overflow: "hidden" }, style]}>
      <GestureDetector gesture={gesture}>
        <View
          testID={testID}
          onLayout={measure}
          collapsable={false}
          accessible
          accessibilityRole="image"
          accessibilityLabel={label}
          accessibilityHint={hint}
          style={{ flex: 1 }}
        >
          {/* The touches land on the frame (in the browser, a drag would otherwise pick up the picture). */}
          <Animated.View
            style={[
              { flex: 1, alignItems: "center", justifyContent: "center", pointerEvents: "none" },
              moved,
            ]}
          >
            {children}
          </Animated.View>
        </View>
      </GestureDetector>
      {overlay}
      {zoomed ? (
        <Pressable
          testID={testID ? `${testID}-reset` : undefined}
          accessibilityRole="button"
          accessibilityLabel={resetLabel}
          onPress={reset}
          hitSlop={6}
          style={({ pressed }) => ({
            position: "absolute",
            top: 4,
            end: 4,
            width: 36,
            height: 36,
            borderRadius: 18,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: withAlpha(c.screen, pressed ? 0.9 : 0.75),
          })}
        >
          <Icon name="minus" size={16} tone="screenText" strokeWidth={2.6} />
        </Pressable>
      ) : null}
    </GestureHandlerRootView>
  );
}
