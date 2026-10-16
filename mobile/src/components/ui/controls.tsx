/**
 * Inputs and pickers of the kit: Input, Segmented (the website's SegmentedSwitch), Switch row,
 * Sheet (a bottom sheet: the phone's form of the website's windows and dialogs), Toast.
 */
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type Ref,
} from "react";
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Pressable,
  ScrollView,
  Switch as RNSwitch,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useAppLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import { Icon } from "./Icon";
import { KEYBOARD_BEHAVIOR, useKeyboardShown } from "./keyboard";
import { hitSlopFor } from "./rules";
import { ScrollRow } from "./ScrollRow";
import { SurfaceProvider } from "./surface";
import { Text } from "./Text";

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
  const row = (
    <View
      onLayout={(e) => setNatural(Math.ceil(e.nativeEvent.layout.width))}
      style={{ flexDirection: "row", gap: 2 }}
    >
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Pressable
            key={o.id}
            testID={testID ? `${testID}-${o.id}` : undefined}
            accessibilityRole="button"
            aria-selected={on}
            onPress={() => onChange(o.id)}
            hitSlop={SEGMENT_SLOP}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 6,
              height: SEGMENT_HEIGHT,
              paddingHorizontal: 12,
              borderRadius: t.radii.md,
              backgroundColor: on ? t.colors.panel : pressed ? t.colors.panel2 : "transparent",
              borderBottomWidth: on ? 2 : 0,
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
  title?: string;
  children: ReactNode;
  /** Fixed under the content (the confirm button). */
  footer?: ReactNode;
  testID?: string;
}

/** A bottom sheet: the phone's form of the website's windows (claim window, product window...). */
export function Sheet({ open, onClose, title, children, footer, testID }: SheetProps) {
  const t = useTheme();
  const tc = useTranslations("common.actions");
  const insets = useSafeAreaInsets();
  // the keyboard covers the bottom safe area: the sheet then sits right on the keyboard
  const keyboard = useKeyboardShown();
  return (
    <Modal
      visible={open}
      transparent
      animationType={t.reducedMotion ? "none" : "slide"}
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView behavior={KEYBOARD_BEHAVIOR} style={{ flex: 1 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tc("close")}
          onPress={onClose}
          style={{ flex: 1, backgroundColor: t.colors.scrim }}
        />
        <View
          testID={testID}
          style={{
            maxHeight: "88%",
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
                accessibilityLabel={tc("close")}
                onPress={onClose}
                hitSlop={CLOSE_SLOP}
              >
                <Icon name="close" size={CLOSE_ICON} tone="muted" />
              </Pressable>
            </View>
          ) : null}
          <SurfaceProvider value="paper">
            <ScrollView
              contentContainerStyle={{ padding: 16, gap: 14 }}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
            >
              {children}
            </ScrollView>
            {footer ? <View style={{ paddingHorizontal: 16, paddingTop: 4 }}>{footer}</View> : null}
          </SurfaceProvider>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/* ---------------------------------------------------------------- Toast */

type ToastKind = "success" | "error" | "info";
interface ToastApi {
  show: (message: string, kind?: ToastKind) => void;
}
const ToastContext = createContext<ToastApi>({ show: () => {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<{ message: string; kind: ToastKind } | null>(null);
  const [opacity] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback(
    (message: string, kind: ToastKind = "info") => {
      setToast({ message, kind });
      if (timer.current) clearTimeout(timer.current);
      Animated.timing(opacity, {
        toValue: 1,
        duration: t.durations.fast,
        useNativeDriver: true,
      }).start();
      timer.current = setTimeout(() => {
        Animated.timing(opacity, {
          toValue: 0,
          duration: t.durations.base,
          useNativeDriver: true,
        }).start(() => setToast(null));
      }, 3200);
    },
    [opacity, t.durations.fast, t.durations.base],
  );
  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast ? (
        <Animated.View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={{
            position: "absolute",
            start: 16,
            end: 16,
            // clear of the tab bar (60) and its raised button (28)
            bottom: insets.bottom + 96,
            opacity,
            flexDirection: "row",
            alignItems: "center",
            gap: 10,
            padding: 12,
            borderRadius: t.radii.tile,
            borderWidth: 1,
            borderColor: toast.kind === "error" ? t.colors.redLine : t.colors.lineHi,
            backgroundColor: t.colors.paper,
          }}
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
