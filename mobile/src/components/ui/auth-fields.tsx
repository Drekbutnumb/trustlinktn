import { useEffect, useState, type ReactNode, type Ref } from "react";
import { Animated, Platform, Pressable, TextInput, View, type TextInputProps } from "react-native";

import { useAppLocale } from "@/lib/i18n";
import { useTheme, type ThemeColors } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import { Icon } from "./Icon";
import { Text } from "./Text";
import { TunisiaFlag } from "../brand/TunisiaFlag";

export function ErrorBadge() {
  const t = useTheme();
  return (
    <View
      style={{
        width: 20,
        height: 20,
        borderRadius: 10,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: t.colors.accBg,
      }}
    >
      <Icon name="close" size={10} strokeWidth={3.6} tone="redText" />
    </View>
  );
}

export function OkBadge() {
  const t = useTheme();
  return (
    <View
      style={{
        width: 20,
        height: 20,
        borderRadius: 10,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: t.colors.green,
      }}
    >
      <Icon name="check" size={12} strokeWidth={3.4} tone="bg" />
    </View>
  );
}

export function ErrorLine({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <View
      testID={testID}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
    >
      <ErrorBadge />
      <Text size={13.5} weight={700} tone="redText" style={{ flex: 1 }}>
        {children}
      </Text>
    </View>
  );
}

const PHONE_SIZES = {
  md: {
    h: 50,
    gap: 8,
    boxPad: 12,
    flag: 20,
    prefix: 14.5,
    pad: 14,
    font: 16,
    weight: 400,
    spacing: 0,
  },
  lg: {
    h: 60,
    gap: 10,
    boxPad: 14,
    flag: 24,
    prefix: 16,
    pad: 16,
    font: 19,
    weight: 500,
    spacing: 0.8,
  },
} as const;

export interface PhoneRowProps extends Omit<TextInputProps, "style" | "value" | "onChangeText"> {
  ref?: Ref<TextInput>;
  value: string;
  onChangeText: (raw: string) => void;
  label: string;
  prefix?: string;
  flag?: boolean;
  invalid?: boolean;
  size?: keyof typeof PHONE_SIZES;
}

export function PhoneRow({
  ref,
  value,
  onChangeText,
  label,
  prefix = "+216",
  flag = false,
  invalid = false,
  size = "md",
  onFocus,
  onBlur,
  ...rest
}: PhoneRowProps) {
  const t = useTheme();
  const s = PHONE_SIZES[size];
  const [focused, setFocused] = useState(false);
  const big = size === "lg";
  return (
    <View style={{ flexDirection: "row", gap: s.gap, direction: "ltr" }}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          height: s.h,
          flexDirection: "row",
          alignItems: "center",
          gap: s.gap,
          paddingHorizontal: s.boxPad,
          borderRadius: t.radii.md,
          borderWidth: 1,
          borderColor: t.colors.line,
          backgroundColor: t.colors.panel2,
        }}
      >
        {flag ? <TunisiaFlag width={s.flag} /> : null}
        <Text face="mono" weight={600} size={s.prefix}>
          {prefix}
        </Text>
      </View>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholderTextColor={t.colors.faint}
        selectionColor={t.colors.red}
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        autoComplete="tel-national"
        returnKeyType="send"
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={{
          flex: 1,
          minWidth: 0,
          height: s.h,
          paddingHorizontal: s.pad,
          borderRadius: t.radii.md,
          borderWidth: big && focused ? 2 : 1,
          borderColor: invalid
            ? big
              ? t.colors.red
              : t.colors.redText
            : focused
              ? big
                ? t.colors.red
                : t.colors.lineHi
              : t.colors.line,
          backgroundColor: t.colors.input,
          color: t.colors.text,
          fontFamily: fontFamily("mono", s.weight, false),
          fontSize: s.font,
          letterSpacing: s.spacing,
          textAlign: "left",
          outlineWidth: 0,
        }}
        {...rest}
      />
    </View>
  );
}

export type CodeBoxState = "idle" | "checking" | "wrong" | "locked" | "ok";

const CODE_SIZES = {
  sm: { h: 58, radius: "tile", font: 24, weight: 700, maxWidth: 52, caret: 24 },
  md: { h: 64, radius: "md", font: 26, weight: 600, maxWidth: undefined, caret: 26 },
  lg: { h: 62, radius: "tile", font: 28, weight: 600, maxWidth: undefined, caret: 28 },
} as const;

function Caret({ height, tone }: { height: number; tone: keyof ThemeColors }) {
  const t = useTheme();
  const [blink] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (t.reducedMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(blink, {
          toValue: 0,
          duration: 450,
          useNativeDriver: Platform.OS !== "web",
        }),
        Animated.timing(blink, {
          toValue: 1,
          duration: 450,
          useNativeDriver: Platform.OS !== "web",
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [blink, t.reducedMotion]);
  return (
    <Animated.View style={{ width: 2, height, backgroundColor: t.colors[tone], opacity: blink }} />
  );
}

const OTP_AUTOFILL = Platform.select({
  android: { autoComplete: "sms-otp" as const },
  ios: { autoComplete: "one-time-code" as const, textContentType: "oneTimeCode" as const },
  default: { autoComplete: "one-time-code" as const },
});

export interface CodeBoxesProps {
  ref?: Ref<TextInput>;
  value: string;
  onChangeText: (raw: string) => void;
  length?: number;
  state?: CodeBoxState;
  invalid?: boolean;
  readOnly?: boolean;
  size?: keyof typeof CODE_SIZES;
  activeTone?: keyof ThemeColors;
  caret?: boolean;
  attempt?: number;
  label: string;
  hint?: string;
  autoFocus?: boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  testID?: string;
  inputTestID?: string;
}

export function CodeBoxes({
  ref,
  value,
  onChangeText,
  length = 6,
  state = "idle",
  invalid = false,
  readOnly = false,
  size = "md",
  activeTone = "red",
  caret = true,
  attempt = 0,
  label,
  hint,
  autoFocus,
  onFocus,
  onBlur,
  testID,
  inputTestID,
}: CodeBoxesProps) {
  const t = useTheme();
  const s = CODE_SIZES[size];
  const [focused, setFocused] = useState(false);
  const [shake] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (state !== "wrong" || t.reducedMotion) return;
    shake.setValue(0);
    const step = (toValue: number) =>
      Animated.timing(shake, { toValue, duration: 70, useNativeDriver: Platform.OS !== "web" });
    Animated.sequence([step(-7), step(7), step(-5), step(5), step(-2), step(0)]).start();
  }, [state, attempt, shake, t.reducedMotion]);

  const boxes = Array.from({ length }, (_, i) => i);
  const current = Math.min(value.length, length - 1);
  const bad = state === "wrong" || state === "locked";
  return (
    <Animated.View testID={testID} style={{ direction: "ltr", transform: [{ translateX: shake }] }}>
      <View style={{ flexDirection: "row", gap: 8, justifyContent: "center" }}>
        {boxes.map((index) => {
          const digit = value[index] ?? "";
          const active =
            focused && !readOnly && state === "idle" && index === current && value.length < length;
          const border = bad
            ? t.colors.red
            : invalid
              ? t.colors.redText
              : state === "ok"
                ? t.colors.green
                : active
                  ? t.colors[activeTone]
                  : digit
                    ? t.colors.lineHi
                    : t.colors.line;
          const wash =
            state === "wrong" ? t.colors.accBg : state === "ok" ? t.colors.greenBg : t.colors.input;
          return (
            <View
              key={index}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{
                flex: 1,
                minWidth: 0,
                maxWidth: s.maxWidth,
                height: s.h,
                borderRadius: t.radii[s.radius],
                borderWidth: active ? 2 : 1,
                borderColor: border,
                backgroundColor: wash,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {digit ? (
                <Text
                  face="mono"
                  weight={s.weight}
                  size={s.font}
                  lineHeight={Math.round(s.font * 1.22)}
                  tone={readOnly && state === "idle" ? "muted" : "text"}
                >
                  {digit}
                </Text>
              ) : active && caret ? (
                <Caret height={s.caret} tone={activeTone === "red" ? "redText" : activeTone} />
              ) : null}
            </View>
          );
        })}
      </View>
      <TextInput
        ref={ref}
        testID={inputTestID}
        accessibilityLabel={label}
        accessibilityHint={hint}
        value={value}
        editable={!readOnly}
        onChangeText={onChangeText}
        onFocus={() => {
          setFocused(true);
          onFocus?.();
        }}
        onBlur={() => {
          setFocused(false);
          onBlur?.();
        }}
        autoFocus={autoFocus}
        keyboardType="number-pad"
        inputMode="numeric"
        {...OTP_AUTOFILL}
        maxLength={length}
        caretHidden
        contextMenuHidden={false}
        selectionColor="transparent"
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          start: 0,
          end: 0,
          opacity: 0.011,
          color: "transparent",
          fontSize: 16,
        }}
      />
    </Animated.View>
  );
}

export interface PasswordFieldProps extends Omit<TextInputProps, "secureTextEntry" | "style"> {
  ref?: Ref<TextInput>;
  borderTone?: "line" | "red" | "green";
  showLabel: string;
  hideLabel: string;
  isNew?: boolean;
}

export function PasswordField({
  ref,
  borderTone = "line",
  showLabel,
  hideLabel,
  isNew = false,
  onFocus,
  onBlur,
  ...rest
}: PasswordFieldProps) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const [shown, setShown] = useState(false);
  const [focused, setFocused] = useState(false);
  const border =
    borderTone === "red"
      ? t.colors.redText
      : borderTone === "green"
        ? t.colors.green
        : focused
          ? t.colors.lineHi
          : t.colors.line;
  return (
    <View style={{ justifyContent: "center" }}>
      <View pointerEvents="none" style={{ position: "absolute", start: 14, zIndex: 1 }}>
        <Icon name="lock" size={16} strokeWidth={2.1} tone="faint" />
      </View>
      <TextInput
        ref={ref}
        secureTextEntry={!shown}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        textContentType={isNew ? "newPassword" : "password"}
        autoComplete={
          isNew
            ? Platform.OS === "android"
              ? "password-new"
              : "new-password"
            : Platform.OS === "android"
              ? "password"
              : "current-password"
        }
        placeholderTextColor={t.colors.faint}
        selectionColor={t.colors.red}
        {...rest}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={{
          height: 50,
          paddingStart: 42,
          paddingEnd: 52,
          borderRadius: t.radii.md,
          borderWidth: 1,
          borderColor: border,
          backgroundColor: t.colors.input,
          color: t.colors.text,
          fontFamily: fontFamily("mono", 400, false),
          fontSize: 16,
          textAlign: rtl ? "right" : "left",
        }}
      />
      <Pressable
        testID="password-toggle"
        accessibilityRole="button"
        accessibilityLabel={shown ? hideLabel : showLabel}
        aria-checked={shown}
        onPress={() => setShown((v) => !v)}
        style={{
          position: "absolute",
          end: 3,
          width: 44,
          height: 44,
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Icon name={shown ? "eyeOff" : "eye"} size={18} strokeWidth={2.2} tone="muted" />
      </Pressable>
    </View>
  );
}
