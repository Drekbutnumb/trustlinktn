/**
 * Every window of the app opens and closes the same way (the motion language: `motion.ts`). A
 * window is a Modal of its own (on Android a window of the phone: a screenshot block held by the
 * screen under it is copied when it opens), drawn by the kit:
 *
 * - `sheet` (the kit's `Sheet`, the guide's windows): the page dims while the sheet rises from the
 *   bottom on a critically damped spring; it closes faster, sliding back down. It follows a drag
 *   down (from its head, or from anywhere when its content does not scroll) and, let go far or
 *   fast enough, leaves with the finger's speed; otherwise it springs back;
 * - `screen` (a full-screen window: the product editor, "Mode préparation"): the whole window
 *   rises over the dimmed screen and slides down when it closes;
 * - `photo` (a picture on the whole screen): it fades in from slightly smaller, and fades out.
 *
 * Reduced motion: no movement, the window fades in and out. While it closes, a window keeps what
 * it showed when it was open (its words do not vanish under the finger). A window drawn only while
 * open (a fresh form each time: `open ? <Window/> : null`) goes inside a `Presence`, which keeps it
 * until it has closed.
 */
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
/**
 * A drag that closes sends the window away at once and asks its owner; an owner that keeps it
 * open (a draft to keep first) gets it back after this (ms).
 */
const HOLD_OUT = 400;
/** A `Presence` whose window never reported its closing lets go after this. */
const PRESENCE_FALLBACK = 800;
/** How far under a window's head a drag still moves it (px). */
const HEAD_SLOP = 14;

/* ---------------------------------------------------------------- Presence */

interface PresenceValue {
  open: boolean;
  onClosed: () => void;
}

const PresenceContext = createContext<PresenceValue | null>(null);

/**
 * Keeps a window drawn only while open (`open ? <Body/> : null`) until it has closed:
 * `<Presence open={open}><Body/></Presence>` (or `<Presence open={!!x}>{x ? <Body x={x}/> :
 * null}</Presence>`: while it closes, the children it had open stay). The first window inside
 * follows `open` and tells when its closing is over; then the children go (a fresh form the next
 * time).
 */
export function Presence({ open, children }: { open: boolean; children: ReactNode }) {
  const [mounted, setMounted] = useState(open);
  const [kept, setKept] = useState<ReactNode>(children);
  if (open && !mounted) setMounted(true);
  if (open && kept !== children) setKept(children);
  const onClosed = useCallback(() => setMounted(false), []);
  // a window that never says it closed (none inside, or not shown): let go anyway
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

/* ---------------------------------------------------------------- Drag zone */

interface DragZone {
  /** The top part of the window that always drags it (its handle and title), in px. */
  head: SharedValue<number>;
  /** Its content does not scroll: a drag anywhere moves the window. */
  fits: SharedValue<boolean>;
}

const DragZoneContext = createContext<DragZone | null>(null);

/**
 * For what a window draws inside: where it can be dragged from. `onHeadLayout` on its head (the
 * handle and the title); `onViewportLayout` and `onContentSizeChange` on its scroll view (its
 * content fits: a drag anywhere moves the window; it scrolls: only from the head).
 */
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
        // and a little below it (the content's top padding): a handle alone is a thin strip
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

/* ---------------------------------------------------------------- Window */

export interface WindowProps {
  open: boolean;
  /** Asked to close: the backdrop, a drag down, the phone's back button (Escape in the browser). */
  onClose: () => void;
  /** Once the closing motion is over (the window is gone). */
  onClosed?: () => void;
  kind?: WindowKind;
  /**
   * `false`: a decision (the guide's windows): a press beside it and a drag do nothing; the back
   * button still asks `onClose`.
   */
  dismissible?: boolean;
  /** The window's own look (paper, radius, border); a sheet sits at the bottom, at most 88 % high. */
  style?: StyleProp<ViewStyle>;
  /** The backdrop's accessible name when a press on it closes the window. */
  backdropLabel?: string;
  /** The window pads itself above the keyboard (a sheet's fields). Default: sheets only. */
  avoidKeyboard?: boolean;
  testID?: string;
  /** The window's accessible role and name (the guide's dialogs). */
  role?: "dialog";
  accessibilityLabel?: string;
  children: ReactNode;
}

/**
 * The window's life: drawn from the moment it opens until its closing motion is over, with what it
 * showed when it was open (its motion lives in `WindowBody`, only while it is drawn).
 */
export function Window({ open: ownOpen, onClosed, children, ...rest }: WindowProps) {
  const presence = useContext(PresenceContext);
  const open = ownOpen && (presence?.open ?? true);
  const [shown, setShown] = useState(open);
  const [kept, setKept] = useState<ReactNode>(children);
  if (open && !shown) setShown(true);
  if (open && kept !== children) setKept(children);

  // its closing is over: gone, unless it was opened again meanwhile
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
      {/* a window inside this one has its own presence */}
      <PresenceContext.Provider value={null}>{open ? children : kept}</PresenceContext.Provider>
    </WindowBody>
  );
}

type BodyProps = Omit<WindowProps, "onClosed"> & { onFinished: () => void };

/** The window while it is drawn: its rise, its drag, its closing (see the module's comment). */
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

  // y: how far down the window sits (px), from below the screen; fade: 0..1 (photos, reduced motion)
  const y = useSharedValue(kind === "photo" || reduced ? 0 : screenH);
  const fade = useSharedValue(0);
  // its height (a sheet: once measured; a full-screen window: the screen's)
  const height = useSharedValue(kind === "screen" ? screenH : 0);
  // a drag let it go towards the bottom (set on the UI thread), and at what speed
  const flung = useSharedValue(false);
  const release = useSharedValue(0);
  // where it can be dragged from (`useWindowDrag`), where the running touch started
  const head = useSharedValue(0);
  const fits = useSharedValue(true);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startLocal = useSharedValue(0);
  const base = useSharedValue(0);
  // a sheet rises once its height is known
  const [measured, setMeasured] = useState(kind !== "sheet");

  // open: rise (once measured); closed: leave, then tell the window it is over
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
        // from just below the screen's edge, or from where it is (opened again while closing)
        if (y.get() > height.get()) y.set(height.get());
        fade.set(1);
        y.set(withSpring(0, RISE));
      }
      return;
    }
    if (reduced) {
      // a window let go by a drag stays where the finger left it while it fades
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
      // already on its way down with the finger's speed: on to the end (it no longer comes back)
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
    // one finger: a pinch inside (a proof zoomed) is never taken for a drag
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
      // from its head always; from its content only when that does not scroll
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
      // it goes at once with the finger's speed and its owner is asked; still open once it is
      // out (an owner that keeps it: a draft to keep first), it comes back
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
        // the page under the window, dimmed (a button that closes it, when a press beside closes)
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
          // a decision: a press beside the window does nothing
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
      // the window draws its own motion; Android draws it under the bars, edge to edge
      statusBarTranslucent
      navigationBarTranslucent
    >
      {/* a modal is a window of its own: on Android its gestures need their own root, and it
          is laid out in the reader's direction again (the app sets `direction`, not I18nManager) */}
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
