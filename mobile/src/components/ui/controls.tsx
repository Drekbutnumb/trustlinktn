/**
 * Inputs and pickers of the kit: Input, Segmented (the website's SegmentedSwitch), Switch row,
 * Sheet (a bottom sheet: the phone's form of the website's windows and dialogs), Toast.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import {
  Pressable,
  ScrollView,
  Switch as RNSwitch,
  TextInput,
  View,
  type LayoutChangeEvent,
  type TextInputProps,
} from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { scheduleOnRN } from "react-native-worklets";

import { useAppLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import { Icon } from "./Icon";
import { useKeyboardShown } from "./keyboard";
import { CURVES, EXITS, FADES, SPRINGS, TRAVEL } from "./motion";
import { hitSlopFor } from "./rules";
import { ScrollRow } from "./ScrollRow";
import { SurfaceProvider } from "./surface";
import { Text } from "./Text";
import { useWindowDrag, Window } from "./window";

/** A Segmented option is drawn 32 px high; its touch area is 44. */
const SEGMENT_HEIGHT = 32;
const SEGMENT_SLOP = hitSlopFor(SEGMENT_HEIGHT);
/** The sheet's X is an 18 px icon; its touch area is 44 x 44. */
const CLOSE_ICON = 18;
const CLOSE_SLOP = hitSlopFor(CLOSE_ICON, CLOSE_ICON);

/* ---------------------------------------------------------------- Input */

export interface InputProps extends TextInputProps {
  ref?: Ref<TextInput>;
  label?: string;
  hint?: string;
  error?: string | null;
  mono?: boolean;
}

export function Input({ ref, label, hint, error, mono, style, multiline, ...rest }: InputProps) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      {label ? (
        <Text size={13} weight={600} tone="muted">
          {label}
        </Text>
      ) : null}
      <TextInput
        ref={ref}
        placeholderTextColor={t.colors.faint}
        selectionColor={t.colors.red}
        {...rest}
        multiline={multiline}
        onFocus={(e) => {
          setFocused(true);
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          rest.onBlur?.(e);
        }}
        style={[
          {
            minHeight: multiline ? 96 : 46,
            paddingHorizontal: 12,
            paddingVertical: multiline ? 10 : 0,
            borderRadius: t.radii.md,
            borderWidth: 1,
            borderColor: error ? t.colors.redText : focused ? t.colors.lineHi : t.colors.line,
            backgroundColor: t.colors.input,
            color: t.colors.text,
            fontFamily: fontFamily(mono ? "mono" : "sans", 400, rtl),
            fontSize: 15,
            textAlign: rtl ? "right" : "left",
            textAlignVertical: multiline ? "top" : "center",
          },
          style,
        ]}
      />
      {error ? (
        <Text size={12.5} tone="redText" accessibilityRole="alert">
          {error}
        </Text>
      ) : hint ? (
        <Text size={12.5} tone="faint">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

/* ---------------------------------------------------------------- Segmented */

/** The bordered pill around the options: its padding and border on each side. */
const SEGMENT_CHROME = (3 + 1) * 2;

const GLIDE = { ...SPRINGS.glide, overshootClamping: true };

/**
 * The chosen option's mark (its panel and red underline): placed under the chosen option once the
 * options are measured, then it glides to the option picked (on the UI thread). Reduced motion:
 * it jumps.
 */
function useGlide(value: string, reduced: boolean) {
  const [frames, setFrames] = useState<Record<string, { x: number; w: number }>>({});
  const x = useSharedValue(0);
  const w = useSharedValue(0);
  const placed = useRef(false);
  const frame = frames[value];
  const fx = frame?.x;
  const fw = frame?.w;
  useEffect(() => {
    if (fx === undefined || fw === undefined) return;
    if (!placed.current || reduced) {
      placed.current = true;
      x.set(fx);
      w.set(fw);
      return;
    }
    x.set(withSpring(fx, GLIDE));
    w.set(withSpring(fw, GLIDE));
  }, [fx, fw, reduced, x, w]);
  const style = useAnimatedStyle(() => ({
    width: w.get(),
    transform: [{ translateX: x.get() }],
  }));
  const chosen = useRef(value);
  useEffect(() => {
    chosen.current = value;
  });
  const measure = useCallback(
    (id: string, e: LayoutChangeEvent) => {
      const { x: ox, width } = e.nativeEvent.layout;
      // the first placement before the mark is drawn (no frame without it)
      if (id === chosen.current && !placed.current) {
        placed.current = true;
        x.set(ox);
        w.set(width);
      }
      setFrames((all) =>
        all[id] && all[id].x === ox && all[id].w === width
          ? all
          : { ...all, [id]: { x: ox, w: width } },
      );
    },
    [x, w],
  );
  return { ready: frame !== undefined, style, measure };
}

/**
 * The website's SegmentedSwitch. All options fit: the bordered pill, as on the website. They do
 * not fit (long words, Arabic, a narrow phone): a plain row that scrolls sideways (`ScrollRow`:
 * to the screen's edges, the trailing edge fading), never a bordered box cut in the middle of a
 * word.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  testID,
}: {
  options: readonly { id: T; label: string; count?: number }[];
  value: T;
  onChange: (id: T) => void;
  testID?: string;
}) {
  const t = useTheme();
  // the room it has, and the options' own width (both independent of how it is drawn)
  const [box, setBox] = useState(0);
  const [natural, setNatural] = useState(0);
  const scrolls = box > 0 && natural > 0 && natural + SEGMENT_CHROME > box;
  // the chosen option's mark glides to the option picked (once the options are measured)
  const glide = useGlide(value, t.reducedMotion);
  const row = (
    <View
      onLayout={(e) => setNatural(Math.ceil(e.nativeEvent.layout.width))}
      style={{ flexDirection: "row", gap: 2 }}
    >
      {glide.ready ? (
        <Animated.View
          pointerEvents="none"
          style={[
            {
              position: "absolute",
              // measured from the physical left in both directions (onLayout's x)
              left: 0,
              top: 0,
              height: SEGMENT_HEIGHT,
              borderRadius: t.radii.md,
              backgroundColor: t.colors.panel,
              borderBottomWidth: 2,
              borderBottomColor: t.colors.red,
            },
            glide.style,
          ]}
        />
      ) : null}
      {options.map((o) => {
        const on = o.id === value;
        // until the mark is placed, the chosen option draws its own
        const own = on && !glide.ready;
        return (
          <Pressable
            key={o.id}
            testID={testID ? `${testID}-${o.id}` : undefined}
            accessibilityRole="button"
            aria-selected={on}
            onPress={() => onChange(o.id)}
            onLayout={(e) => glide.measure(o.id, e)}
            hitSlop={SEGMENT_SLOP}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              height: SEGMENT_HEIGHT,
              paddingHorizontal: 12,
              borderRadius: t.radii.md,
              backgroundColor: own
                ? t.colors.panel
                : pressed && !on
                  ? t.colors.panel2
                  : "transparent",
              borderBottomWidth: own ? 2 : 0,
              borderBottomColor: t.colors.red,
            })}
          >
            <Text size={13} weight={700} tone={on ? "text" : "muted"} numberOfLines={1}>
              {o.label}
            </Text>
            {o.count !== undefined && o.count !== null ? (
              <Text face="mono" size={11} tone="muted">
                {o.count}
              </Text>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
  return (
    <View testID={testID} onLayout={(e) => setBox(Math.floor(e.nativeEvent.layout.width))}>
      {scrolls ? (
        // 2 px of room above and below: the options' 44 px touch area reaches past the drawn box
        <ScrollRow gap={0} padY={2}>
          {row}
        </ScrollRow>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          scrollEnabled={false}
          // 2 px of room above and below (taken back by the margin, so the layout is unchanged): the
          // options' 44 px touch area reaches past the drawn box, and a scroll view clips touches.
          style={{ flexGrow: 0, marginVertical: -2 }}
          contentContainerStyle={{ paddingVertical: 2 }}
        >
          <View
            style={{
              padding: 3,
              borderRadius: t.radii.lg,
              borderWidth: 1,
              borderColor: t.colors.line,
              backgroundColor: t.colors.input,
            }}
          >
            {row}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

/* ---------------------------------------------------------------- Switch row */

export function SwitchRow({
  label,
  hint,
  value,
  onChange,
  disabled,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight={600}>{label}</Text>
        {hint ? (
          <Text size={13} tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      <RNSwitch
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ false: t.colors.line, true: t.colors.red }}
        thumbColor={t.colors.text}
        // react-native-web (the preview) reads its own prop for the on state
        {...({ activeThumbColor: t.colors.text } as object)}
      />
    </View>
  );
}

/* ---------------------------------------------------------------- Sheet */

export interface SheetProps {
  open: boolean;
  onClose: () => void;
  /** Once it has closed (its closing motion is over). */
  onClosed?: () => void;
  title?: string;
  children: ReactNode;
  /** Fixed under the content (the confirm button). */
  footer?: ReactNode;
  /** `false`: a decision: a press beside it and a drag down do nothing (the back button closes). */
  dismissible?: boolean;
  testID?: string;
}

/**
 * A bottom sheet: the phone's form of the website's windows (claim window, product window...).
 * It opens and closes as every window (`Window`: the page dims, the sheet rises, it follows a drag
 * down from its head, or from anywhere when its content does not scroll).
 */
export function Sheet({
  open,
  onClose,
  onClosed,
  title,
  children,
  footer,
  dismissible = true,
  testID,
}: SheetProps) {
  const t = useTheme();
  const tc = useTranslations("common.actions");
  const insets = useSafeAreaInsets();
  // the keyboard covers the bottom safe area: the sheet then sits right on the keyboard
  const keyboard = useKeyboardShown();
  return (
    <Window
      open={open}
      onClose={onClose}
      onClosed={onClosed}
      dismissible={dismissible}
      backdropLabel={tc("close")}
      testID={testID}
      style={{
        backgroundColor: t.colors.paper,
        borderTopLeftRadius: t.radii.xl,
        borderTopRightRadius: t.radii.xl,
        borderWidth: 1,
        borderColor: t.colors.lineHi,
        // the website's bottom sheet: shadow-lg over the dimmed page (--scrim)
        boxShadow: t.shadows.lg,
        paddingBottom: (keyboard ? 0 : insets.bottom) + 8,
      }}
    >
      <SheetBody title={title} footer={footer} onClose={onClose} closeLabel={tc("close")}>
        {children}
      </SheetBody>
    </Window>
  );
}

/** Inside the window: its handle and title (the part that always drags it), content, footer. */
function SheetBody({
  title,
  footer,
  onClose,
  closeLabel,
  children,
}: {
  title?: string;
  footer?: ReactNode;
  onClose: () => void;
  closeLabel: string;
  children: ReactNode;
}) {
  const t = useTheme();
  const drag = useWindowDrag();
  return (
    <>
      <View onLayout={drag.onHeadLayout}>
        <View style={{ alignItems: "center", paddingTop: 8 }}>
          <View
            style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: t.colors.lineHi }}
          />
        </View>
        {title ? (
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              paddingHorizontal: 16,
              paddingTop: 10,
              gap: 8,
            }}
          >
            <Text face="display" weight={700} size={19} style={{ flex: 1 }}>
              {title}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={closeLabel}
              onPress={onClose}
              hitSlop={CLOSE_SLOP}
            >
              <Icon name="close" size={CLOSE_ICON} tone="muted" />
            </Pressable>
          </View>
        ) : null}
      </View>
      <SurfaceProvider value="paper">
        <ScrollView
          contentContainerStyle={{ padding: 16, gap: 14 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onLayout={drag.onViewportLayout}
          onContentSizeChange={drag.onContentSizeChange}
        >
          {children}
        </ScrollView>
        {footer ? <View style={{ paddingHorizontal: 16, paddingTop: 4 }}>{footer}</View> : null}
      </SurfaceProvider>
    </>
  );
}

/* ---------------------------------------------------------------- Toast */

type ToastKind = "success" | "error" | "info";
interface ToastApi {
  show: (message: string, kind?: ToastKind) => void;
}
const ToastContext = createContext<ToastApi>({ show: () => {} });

/** How long a toast stays (ms). */
const TOAST_FOR = 3200;
const TOAST_RISE = { ...SPRINGS.rise, overshootClamping: true };
const TOAST_OUT = Easing.bezier(...CURVES.in);

/**
 * A short message at the top of the screen: it slides down from the top while it fades in, and
 * goes back up fading out (reduced motion: it only fades).
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const reduced = t.reducedMotion;
  const [toast, setToast] = useState<{ message: string; kind: ToastKind } | null>(null);
  // 0 hidden .. 1 shown
  const shown = useSharedValue(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clear = useCallback(() => setToast(null), []);
  const hide = useCallback(() => {
    shown.set(
      withTiming(
        0,
        { duration: reduced ? FADES.quick : EXITS.window, easing: TOAST_OUT },
        (done) => {
          "worklet";
          if (done) scheduleOnRN(clear);
        },
      ),
    );
  }, [shown, reduced, clear]);

  const show = useCallback(
    (message: string, kind: ToastKind = "info") => {
      setToast({ message, kind });
      if (timer.current) clearTimeout(timer.current);
      shown.set(
        reduced
          ? withTiming(1, { duration: FADES.quick, easing: Easing.bezier(...CURVES.out) })
          : withSpring(1, TOAST_RISE),
      );
      timer.current = setTimeout(hide, TOAST_FOR);
    },
    [shown, reduced, hide],
  );
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );
  const api = useMemo(() => ({ show }), [show]);
  const motion = useAnimatedStyle(() => ({
    opacity: shown.get(),
    transform: [{ translateY: reduced ? 0 : (shown.get() - 1) * TRAVEL.toast }],
  }));

  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast ? (
        <Animated.View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          testID="toast"
          style={[
            {
              position: "absolute",
              start: 16,
              end: 16,
              // under the status bar, over the screen's title row
              top: insets.top + 8,
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              padding: 12,
              borderRadius: t.radii.tile,
              borderWidth: 1,
              borderColor: toast.kind === "error" ? t.colors.redLine : t.colors.lineHi,
              backgroundColor: t.colors.paper,
              boxShadow: t.shadows.md,
            },
            motion,
          ]}
        >
          <Icon
            name={toast.kind === "error" ? "alert" : toast.kind === "success" ? "check" : "info"}
            size={16}
            tone={toast.kind === "error" ? "redText" : toast.kind === "success" ? "green" : "muted"}
          />
          <Text size={14} style={{ flex: 1 }}>
            {toast.message}
          </Text>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

/** `const toast = useToast(); toast.show("Enregistré", "success")`. */
export function useToast(): ToastApi {
  return useContext(ToastContext);
}
