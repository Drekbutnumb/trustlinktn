import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Gesture, GestureDetector, GestureHandlerRootView } from "react-native-gesture-handler";
import Animated, {
  cancelAnimation,
  Easing,
  withDelay,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";

import { useAppLocale } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { KEYBOARD_BEHAVIOR } from "./keyboard";
import {
  CURVES,
  DISMISS,
  dragCloses,
  EXITS,
  FADES,
  flingDuration,
  resist,
  SPRINGS,
  TRAVEL,
} from "./motion";

export type WindowKind = "sheet" | "screen" | "photo";

const RISE = { ...SPRINGS.rise, overshootClamping: true };
const IN = Easing.bezier(...CURVES.in);
const OUT = Easing.bezier(...CURVES.out);
const HOLD_OUT = 400;
const PRESENCE_FALLBACK = 800;
const HEAD_SLOP = 14;

interface PresenceValue {
  open: boolean;
  onClosed: () => void;
}

const PresenceContext = createContext<PresenceValue | null>(null);

export function Presence({ open, children }: { open: boolean; children: ReactNode }) {
  const [mounted, setMounted] = useState(open);
  const [kept, setKept] = useState<ReactNode>(children);
  if (open && !mounted) setMounted(true);
  if (open && kept !== children) setKept(children);
  const onClosed = useCallback(() => setMounted(false), []);
  useEffect(() => {
    if (open || !mounted) return;
    const timer = setTimeout(() => setMounted(false), PRESENCE_FALLBACK);
    return () => clearTimeout(timer);
  }, [open, mounted]);
  if (!mounted) return null;
  return (
    <PresenceContext.Provider value={{ open, onClosed }}>
      {open ? children : kept}
    </PresenceContext.Provider>
  );
}

interface DragZone {
  head: SharedValue<number>;
  fits: SharedValue<boolean>;
}

const DragZoneContext = createContext<DragZone | null>(null);

export function useWindowDrag() {
  const zone = useContext(DragZoneContext);
  const viewport = useRef(0);
  const content = useRef(0);
  const update = useCallback(() => {
    if (!zone || viewport.current <= 0) return;
    zone.fits.set(content.current <= viewport.current + 1);
  }, [zone]);
  return {
    onHeadLayout: useCallback(
      (e: LayoutChangeEvent) => {
        if (!zone) return;
        const { y, height } = e.nativeEvent.layout;
        zone.head.set(y + height + HEAD_SLOP);
      },
      [zone],
    ),
    onViewportLayout: useCallback(
      (e: LayoutChangeEvent) => {
        viewport.current = e.nativeEvent.layout.height;
        update();
      },
      [update],
    ),
    onContentSizeChange: useCallback(
      (_w: number, h: number) => {
        content.current = h;
        update();
      },
      [update],
    ),
  };
}

export interface WindowProps {
  open: boolean;
  onClose: () => void;
  onClosed?: () => void;
  kind?: WindowKind;
  dismissible?: boolean;
  style?: StyleProp<ViewStyle>;
  backdropLabel?: string;
  avoidKeyboard?: boolean;
  testID?: string;
  role?: "dialog";
  accessibilityLabel?: string;
  children: ReactNode;
}

export function Window({ open: ownOpen, onClosed, children, ...rest }: WindowProps) {
  const presence = useContext(PresenceContext);
  const open = ownOpen && (presence?.open ?? true);
  const [shown, setShown] = useState(open);
  const [kept, setKept] = useState<ReactNode>(children);
  if (open && !shown) setShown(true);
  if (open && kept !== children) setKept(children);

  const openNow = useRef(open);
  const after = useRef<() => void>(() => undefined);
  useEffect(() => {
    openNow.current = open;
    after.current = () => {
      if (openNow.current) return;
      setShown(false);
      onClosed?.();
      presence?.onClosed();
    };
  });
  const finished = useCallback(() => after.current(), []);

  if (!shown) return null;
  return (
    <WindowBody {...rest} open={open} onFinished={finished}>
      <PresenceContext.Provider value={null}>{open ? children : kept}</PresenceContext.Provider>
    </WindowBody>
  );
}

type BodyProps = Omit<WindowProps, "onClosed"> & { onFinished: () => void };

function WindowBody({
  open,
  onClose,
  onFinished,
  kind = "sheet",
  dismissible = true,
  style,
  backdropLabel,
  avoidKeyboard = kind === "sheet",
  testID,
  role,
  accessibilityLabel,
  children,
}: BodyProps) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const reduced = t.reducedMotion;
  const { height: screenH } = useWindowDimensions();

  const y = useSharedValue(kind === "photo" || reduced ? 0 : screenH);
  const fade = useSharedValue(0);
  const height = useSharedValue(kind === "screen" ? screenH : 0);
  const flung = useSharedValue(false);
  const release = useSharedValue(0);
  const head = useSharedValue(0);
  const fits = useSharedValue(true);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startLocal = useSharedValue(0);
  const base = useSharedValue(0);
  const [measured, setMeasured] = useState(kind !== "sheet");

  useEffect(() => {
    const done = (finished?: boolean) => {
      "worklet";
      if (finished) scheduleOnRN(onFinished);
    };
    if (open) {
      if (!measured) return;
      if (reduced) {
        y.set(0);
        fade.set(withTiming(1, { duration: FADES.quick, easing: OUT }));
      } else if (kind === "photo") {
        fade.set(withSpring(1, RISE));
      } else {
        if (y.get() > height.get()) y.set(height.get());
        fade.set(1);
        y.set(withSpring(0, RISE));
      }
      return;
    }
    if (reduced) {
      cancelAnimation(y);
      flung.set(false);
      fade.set(withTiming(0, { duration: FADES.quick, easing: IN }, done));
      return;
    }
    if (kind === "photo") {
      fade.set(withTiming(0, { duration: EXITS.photo, easing: IN }, done));
      return;
    }
    const to = height.get() > 0 ? height.get() : screenH;
    if (flung.get()) {
      flung.set(false);
      const duration = flingDuration(to - y.get(), release.get());
      y.set(withTiming(to, { duration, easing: Easing.out(Easing.quad) }, done));
      return;
    }
    const duration = kind === "screen" ? EXITS.screen : EXITS.window;
    y.set(withTiming(to, { duration, easing: IN }, done));
  }, [open, measured, reduced, kind, screenH, onFinished, y, fade, height, flung, release]);

  const onLayout = (e: LayoutChangeEvent) => {
    if (kind === "photo") return;
    const h = e.nativeEvent.layout.height;
    height.set(kind === "screen" ? h || screenH : h);
    if (!measured && h > 0) setMeasured(true);
  };

  const draggable = kind === "sheet" && dismissible;
  const pan = Gesture.Pan()
    .withTestId(`${testID ?? "window"}-drag`)
    .enabled(draggable && open)
    .maxPointers(1)
    .manualActivation(true)
    .onTouchesDown((e) => {
      "worklet";
      const touch = e.allTouches[0];
      if (!touch) return;
      startX.set(touch.absoluteX);
      startY.set(touch.absoluteY);
      startLocal.set(touch.y);
    })
    .onTouchesMove((e, manager) => {
      "worklet";
      const touch = e.allTouches[0];
      if (!touch) return;
      if (e.numberOfTouches > 1) {
        manager.fail();
        return;
      }
      if (!fits.get() && startLocal.get() > head.get()) {
        manager.fail();
        return;
      }
      const dx = touch.absoluteX - startX.get();
      const dy = touch.absoluteY - startY.get();
      if (dy > DISMISS.slop && dy > Math.abs(dx)) manager.activate();
      else if (Math.abs(dx) > DISMISS.slop + 2 || dy < -DISMISS.slop) manager.fail();
    })
    .onStart(() => {
      "worklet";
      cancelAnimation(y);
      base.set(y.get());
    })
    .onUpdate((e) => {
      "worklet";
      y.set(resist(base.get() + e.translationY));
    })
    .onEnd((e) => {
      "worklet";
      if (!dragCloses(y.get(), height.get(), e.velocityY)) {
        y.set(reduced ? 0 : withSpring(0, { ...RISE, velocity: e.velocityY }));
        return;
      }
      flung.set(true);
      release.set(e.velocityY);
      const to = height.get();
      const back = withDelay(
        HOLD_OUT,
        reduced ? withTiming(0, { duration: 0 }) : withSpring(0, RISE),
      );
      y.set(
        reduced
          ? back
          : withTiming(
              to,
              {
                duration: flingDuration(to - y.get(), e.velocityY),
                easing: Easing.out(Easing.quad),
              },
              (finished) => {
                "worklet";
                if (finished && flung.get()) y.set(back);
              },
            ),
      );
      scheduleOnRN(onClose);
    });

  const panelMotion = useAnimatedStyle(() => {
    if (kind === "photo") {
      const f = fade.get();
      return {
        opacity: f,
        transform: [{ scale: TRAVEL.photoScale + (1 - TRAVEL.photoScale) * f }],
      };
    }
    return { opacity: reduced ? fade.get() : 1, transform: [{ translateY: y.get() }] };
  });

  const backdropMotion = useAnimatedStyle(() => {
    if (reduced || kind === "photo") return { opacity: fade.get() };
    const h = height.get();
    const shownShare = h > 0 ? 1 - Math.min(Math.max(y.get(), 0), h) / h : 0;
    return { opacity: shownShare };
  });

  const backdrop =
    kind === "photo" ? null : (
      <Animated.View
        style={[StyleSheet.absoluteFill, { backgroundColor: t.colors.scrim }, backdropMotion]}
        importantForAccessibility={dismissible ? "auto" : "no-hide-descendants"}
        accessibilityElementsHidden={!dismissible}
      >
        {dismissible && kind === "sheet" ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={backdropLabel}
            onPress={open ? onClose : undefined}
            style={{ flex: 1 }}
            testID={testID ? `${testID}-backdrop` : undefined}
          />
        ) : (
          <View style={{ flex: 1 }} onStartShouldSetResponder={() => true} />
        )}
      </Animated.View>
    );

  const panel = (
    <Animated.View
      testID={testID}
      onLayout={onLayout}
      pointerEvents={open ? "auto" : "none"}
      role={role}
      aria-modal={role === "dialog" ? true : undefined}
      accessibilityViewIsModal
      accessibilityLabel={accessibilityLabel}
      style={[kind === "sheet" ? { maxHeight: "88%" } : { flex: 1 }, style, panelMotion]}
    >
      <DragZoneContext.Provider value={{ head, fits }}>{children}</DragZoneContext.Provider>
    </Animated.View>
  );

  const body = (
    <View
      style={{ flex: 1, justifyContent: kind === "sheet" ? "flex-end" : "flex-start" }}
      pointerEvents="box-none"
    >
      {draggable ? <GestureDetector gesture={pan}>{panel}</GestureDetector> : panel}
    </View>
  );

  return (
    <Modal
      visible
      transparent
      animationType="none"
      onRequestClose={onClose}
      testID={testID ? `${testID}-modal` : undefined}
      statusBarTranslucent
      navigationBarTranslucent
    >
      <GestureHandlerRootView style={{ flex: 1, direction: rtl ? "rtl" : "ltr" }}>
        {backdrop}
        {avoidKeyboard && Platform.OS !== "web" ? (
          <KeyboardAvoidingView
            behavior={KEYBOARD_BEHAVIOR}
            style={{ flex: 1 }}
            pointerEvents="box-none"
          >
            {body}
          </KeyboardAvoidingView>
        ) : (
          body
        )}
      </GestureHandlerRootView>
    </Modal>
  );
}
