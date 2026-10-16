/**
 * The small parts the "Code SMS" tab, "Mot de passe oublié" and the password tab share (the
 * website's components/sms/* and forgot/PasswordRules), drawn for touch: the "+216" number row,
 * the six code boxes over one input (typing, pasting and the phone's SMS autofill land in the
 * same field), the status line under them, the red error lines and box, the "no account" notice,
 * the password field with its eye, the rules and the strength bar.
 */
import { router, type Href } from "expo-router";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { ActivityIndicator, Animated, Platform, Pressable, TextInput, View, type TextInputProps } from "react-native";

import { Button, Icon, Text } from "@/components/ui";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import { caretAfterEdit } from "../data";
import { haptic, useShake } from "../hooks";
import { signinErrorKey } from "../web/components/sms/errors";
import { CODE_LENGTH, COUNTRY_PREFIX, formatPhone } from "../web/components/sms/phone";
import { formatClock, secondsUntil, useNow } from "../web/components/sms/time";
import type { CodeState } from "../web/components/sms/types";
import { PASSWORD_MIN, type NewPasswordRule } from "../web/components/forgot/password";
import { TunisiaFlag } from "./brand";

/* ---------------------------------------------------------------- number row */

export interface PhoneRowProps {
  digits: string;
  onChange: (raw: string, caret: number | null) => void;
  placeholder: string;
  label: string;
  flag?: boolean;
  focus?: boolean;
  invalid?: boolean;
  onSubmit?: () => void;
  testID?: string;
}

/** The fixed "+216" box and the number typed as `22 123 456`, left to right in every language. */
export function PhoneRow({ digits, onChange, placeholder, label, flag = false, focus = false, invalid = false, onSubmit, testID }: PhoneRowProps) {
  const t = useTheme();
  const ref = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [focus]);
  return (
    <View style={{ flexDirection: "row", gap: 8, direction: "ltr" }}>
      <View
        style={{
          height: 50,
          flexDirection: "row",
          alignItems: "center",
          gap: 8,
          paddingHorizontal: 12,
          borderRadius: t.radii.md,
          borderWidth: 1,
          borderColor: t.colors.line,
          backgroundColor: t.colors.panel2,
        }}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        {flag ? <TunisiaFlag width={20} /> : null}
        <Text face="mono" weight={600} size={14.5}>
          {COUNTRY_PREFIX}
        </Text>
      </View>
      <TextInput
        ref={ref}
        testID={testID}
        accessibilityLabel={label}
        value={formatPhone(digits)}
        onChangeText={(raw) => onChange(raw, caretAfterEdit(digits, raw))}
        placeholder={placeholder}
        placeholderTextColor={t.colors.faint}
        selectionColor={t.colors.red}
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        autoComplete="tel-national"
        returnKeyType="send"
        onSubmitEditing={onSubmit}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={{
          flex: 1,
          minWidth: 0,
          height: 50,
          paddingHorizontal: 14,
          borderRadius: t.radii.md,
          borderWidth: 1,
          borderColor: invalid ? t.colors.redText : focused ? t.colors.lineHi : t.colors.line,
          backgroundColor: t.colors.input,
          color: t.colors.text,
          fontFamily: fontFamily("mono", 400, false),
          fontSize: 16,
          textAlign: "left",
        }}
      />
    </View>
  );
}

/* ---------------------------------------------------------------- code boxes */

const BOXES = Array.from({ length: CODE_LENGTH }, (_, i) => i);

/** The blinking caret of the box the next digit goes to (still with less motion). */
function Caret() {
  const t = useTheme();
  const [blink] = useState(() => new Animated.Value(1));
  useEffect(() => {
    if (t.reducedMotion) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(blink, { toValue: 0, duration: 450, useNativeDriver: Platform.OS !== "web" }),
        Animated.timing(blink, { toValue: 1, duration: 450, useNativeDriver: Platform.OS !== "web" }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [blink, t.reducedMotion]);
  return <Animated.View style={{ width: 2, height: 26, backgroundColor: t.colors.redText, opacity: blink }} />;
}

export interface CodeBoxesProps {
  label: string;
  code: string;
  codeState: CodeState;
  onChange: (value: string) => void;
  readOnly: boolean;
}

/**
 * Six boxes drawn over one transparent input: the phone fills it from the SMS by itself
 * (`oneTimeCode` / `sms-otp`), the flow sends the code at the 6th digit. A wrong code shakes the
 * boxes and buzzes; an accepted one turns them green.
 */
export function CodeBoxes({ label, code, codeState, onChange, readOnly }: CodeBoxesProps) {
  const t = useTheme();
  const [focused, setFocused] = useState(false);
  const { offset, shake } = useShake();
  useEffect(() => {
    if (codeState === "wrong" || codeState === "locked") {
      shake();
      haptic("error");
    } else if (codeState === "ok") {
      haptic("success");
    }
  }, [codeState, shake]);

  return (
    <Animated.View style={{ transform: [{ translateX: offset }], direction: "ltr" }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {BOXES.map((index) => {
          const digit = code[index] ?? "";
          const active = focused && !readOnly && codeState === "idle" && index === code.length;
          const border =
            codeState === "wrong" || codeState === "locked"
              ? t.colors.red
              : codeState === "ok"
                ? t.colors.green
                : active
                  ? t.colors.red
                  : digit
                    ? t.colors.lineHi
                    : t.colors.line;
          const wash =
            codeState === "wrong" ? t.colors.accBg : codeState === "ok" ? t.colors.greenBg : t.colors.input;
          return (
            <View
              key={index}
              style={{
                flex: 1,
                minWidth: 0,
                height: 64,
                borderRadius: t.radii.md,
                borderWidth: active ? 2 : 1,
                borderColor: border,
                backgroundColor: wash,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              {digit ? (
                <Text face="mono" weight={600} size={26} lineHeight={32}>
                  {digit}
                </Text>
              ) : active ? (
                <Caret />
              ) : null}
            </View>
          );
        })}
      </View>
      <TextInput
        testID="code-input"
        accessibilityLabel={label}
        value={code}
        editable={!readOnly}
        onChangeText={onChange}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        // The SMS was just sent: the field is ready to type, paste or fill by itself.
        autoFocus
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete={Platform.OS === "android" ? "sms-otp" : "one-time-code"}
        caretHidden
        selectionColor="transparent"
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          start: 0,
          end: 0,
          opacity: 0,
          color: "transparent",
          fontSize: 16,
        }}
      />
    </Animated.View>
  );
}

/* ---------------------------------------------------------------- errors */

/** The round red badge with a cross (error lines, wrong / locked code). */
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

function ErrorFrame({ children, testID }: { children: ReactNode; testID?: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }} testID={testID ?? "signin-error"}>
      <ErrorBadge />
      <Text size={13.5} weight={700} tone="redText" style={{ flex: 1 }} accessibilityRole="alert">
        {children}
      </Text>
    </View>
  );
}

/** `signin.errors.<code>`, or the `rate_limited` countdown when the API said when to retry. */
export function ErrorLine({ code, retryAt = null }: { code: string | null; retryAt?: number | null }) {
  if (!code) return null;
  if (code === "rate_limited" && retryAt) return <RetryCountdown retryAt={retryAt} />;
  return <MessageLine code={code} />;
}

function MessageLine({ code }: { code: string }) {
  const t = useTranslations("signin");
  return <ErrorFrame>{t(`errors.${signinErrorKey(code)}`)}</ErrorFrame>;
}

function RetryCountdown({ retryAt }: { retryAt: number }) {
  const t = useTranslations("signin.sms");
  const seconds = secondsUntil(retryAt, useNow());
  if (seconds === 0) return null;
  return (
    <ErrorFrame>
      {t.rich("retryIn", {
        time: formatClock(seconds),
        clock: (chunks) => (
          <Text face="mono" size={13.5} weight={700} tone="redText">
            {chunks}
          </Text>
        ),
      })}
    </ErrorFrame>
  );
}

/** The red box of a refused password sign-in (the website's `ErrorBox`). */
export function ErrorBox({ title, children }: { title: string; children?: ReactNode }) {
  const t = useTheme();
  return (
    <View
      testID="signin-error"
      accessibilityRole="alert"
      style={{
        flexDirection: "row",
        alignItems: "flex-start",
        gap: 10,
        paddingHorizontal: 14,
        paddingVertical: 12,
        borderRadius: t.radii.md,
        borderWidth: 1,
        borderColor: t.colors.accLine,
        backgroundColor: t.colors.accBg,
      }}
    >
      <ErrorBadge />
      <View style={{ flex: 1, gap: 2 }}>
        <Text size={14} weight={700} tone="redText">
          {title}
        </Text>
        {children ? (
          <Text size={12.5} tone="muted" lineHeight={19}>
            {children}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

/** An underlined link inside a sentence (`changer`, `connectez-vous par code SMS`). */
export function InlineLink({ children, onPress, label, size = 14 }: { children: ReactNode; onPress: () => void; label?: string; size?: number }) {
  const t = useTheme();
  return (
    <Text
      weight={700}
      size={size}
      accessibilityRole="link"
      accessibilityLabel={label}
      suppressHighlighting
      onPress={onPress}
      style={{ textDecorationLine: "underline", textDecorationColor: t.colors.red }}
    >
      {children}
    </Text>
  );
}

/* ---------------------------------------------------------------- code status */

export interface CodeStatusProps {
  codeState: CodeState;
  attemptsLeft: number;
  expired: boolean;
  hint: string | null;
  checkingLabel: string;
  hasError: boolean;
  onResend: () => void;
  sending: boolean;
  waiting: boolean;
  resendIn?: number;
}

/** The line under the boxes, and "Recevoir un nouveau code" when one is needed (the website's). */
export function CodeStatus({ codeState, attemptsLeft, expired, hint, checkingLabel, hasError, onResend, sending, waiting, resendIn }: CodeStatusProps) {
  const t = useTranslations("signin.sms");
  const theme = useTheme();
  const needsNewCode = codeState === "locked" || (codeState === "idle" && expired);
  const alwaysResend = resendIn !== undefined && (codeState === "idle" || codeState === "wrong");
  const coolingDown = !needsNewCode && (resendIn ?? 0) > 0;
  const canResend = !sending && !waiting && !coolingDown;

  let status: ReactNode = null;
  if (codeState === "checking") {
    status = (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <ActivityIndicator size="small" color={theme.colors.text} />
        <Text size={13} weight={600}>
          {checkingLabel}
        </Text>
      </View>
    );
  } else if (codeState === "wrong" || codeState === "locked") {
    status = (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 }}>
        <ErrorBadge />
        <Text size={13} weight={700} tone="redText" style={{ flexShrink: 1 }}>
          {codeState === "wrong" ? t("wrong", { count: attemptsLeft }) : t("locked")}
        </Text>
      </View>
    );
  } else if (codeState === "ok") {
    status = (
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: theme.colors.green, alignItems: "center", justifyContent: "center" }}>
          <Icon name="check" size={12} strokeWidth={3.4} tone="bg" />
        </View>
        <Text size={13} weight={700}>
          {t("ok")}
        </Text>
      </View>
    );
  } else if (expired) {
    status = (
      <Text size={13} weight={600} tone="redText">
        {t("expired")}
      </Text>
    );
  } else if (hint && !hasError) {
    status = (
      <Text size={13} tone="muted">
        {hint}
      </Text>
    );
  }

  if (!status && !(needsNewCode || alwaysResend)) return null;
  return (
    <View style={{ gap: 10 }} testID="code-status">
      {status ? <View accessibilityLiveRegion="polite">{status}</View> : null}
      {needsNewCode || alwaysResend ? (
        <Button
          testID="code-resend"
          variant="outline"
          size="lg"
          block
          haptic={false}
          loading={sending}
          disabled={!canResend}
          label={
            sending ? t("resending") : coolingDown ? t("resendIn", { time: formatClock(resendIn ?? 0) }) : t("resend")
          }
          onPress={() => {
            if (canResend) onResend();
          }}
        />
      ) : null}
    </View>
  );
}

/* ---------------------------------------------------------------- no account */

/**
 * The code was right but the number has no account: create one, or use another number. The
 * number never goes into the link.
 */
export function NoAccount({ onChangeNumber }: { onChangeNumber: () => void }) {
  const t = useTranslations("signin.sms.noAccount");
  const theme = useTheme();
  const { rtl } = useAppLocale();
  return (
    <View
      testID="no-account"
      accessibilityLiveRegion="polite"
      style={{
        gap: 14,
        padding: 16,
        borderRadius: theme.radii.tile,
        borderWidth: 1,
        borderColor: theme.colors.lineHi,
        backgroundColor: theme.colors.panel2,
      }}
    >
      <View style={{ gap: 4 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
          <Icon name="user" size={17} strokeWidth={2.2} />
          <Text size={15} weight={700}>
            {t("title")}
          </Text>
        </View>
        <Text size={14} tone="muted">
          {t("text")}
        </Text>
      </View>
      <Button
        label={t("signUp")}
        size="lg"
        block
        iconEnd={rtl ? "arrowLeft" : "arrowRight"}
        onPress={() => router.push(ROUTES.signUp as Href)}
      />
      <Button label={t("change")} variant="outline" size="lg" block onPress={onChangeNumber} />
    </View>
  );
}

/* ---------------------------------------------------------------- password field */

export interface PasswordFieldProps extends Omit<TextInputProps, "secureTextEntry" | "style"> {
  inputRef?: RefObject<TextInput | null>;
  borderTone?: "line" | "red" | "green";
  showLabel: string;
  hideLabel: string;
  isNew?: boolean;
}

/** The padlock, the password in mono, the eye that shows it (44 px). */
export function PasswordField({ inputRef, borderTone = "line", showLabel, hideLabel, isNew = false, ...rest }: PasswordFieldProps) {
  const t = useTheme();
  const { rtl } = useAppLocale();
  const [shown, setShown] = useState(false);
  const [focused, setFocused] = useState(false);
  const border =
    borderTone === "red" ? t.colors.redText : borderTone === "green" ? t.colors.green : focused ? t.colors.lineHi : t.colors.line;
  return (
    <View style={{ justifyContent: "center" }}>
      <View pointerEvents="none" style={{ position: "absolute", start: 14, zIndex: 1 }}>
        <Icon name="lock" size={16} strokeWidth={2.1} tone="faint" />
      </View>
      <TextInput
        ref={inputRef}
        secureTextEntry={!shown}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
        textContentType={isNew ? "newPassword" : "password"}
        autoComplete={isNew ? (Platform.OS === "android" ? "password-new" : "new-password") : Platform.OS === "android" ? "password" : "current-password"}
        placeholderTextColor={t.colors.faint}
        selectionColor={t.colors.red}
        {...rest}
        onFocus={(e) => {
          setFocused(true);
          rest.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          rest.onBlur?.(e);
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
        accessibilityState={{ checked: shown }}
        onPress={() => setShown((v) => !v)}
        style={{ position: "absolute", end: 3, width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
      >
        <Icon name={shown ? "eyeOff" : "eye"} size={18} strokeWidth={2.2} tone="muted" />
      </Pressable>
    </View>
  );
}

/* ---------------------------------------------------------------- rules + strength */

/** The three rules under the new password: red with a cross until met, then green with a check. */
export function PasswordRules({ rules }: { rules: NewPasswordRule[] }) {
  const t = useTranslations("signin.forgot.rules");
  const theme = useTheme();
  return (
    <View style={{ gap: 6 }} testID="password-rules">
      {rules.map((rule) => (
        <View
          key={rule.id}
          style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
          accessibilityLabel={`${rule.id === "length" ? t("length", { min: PASSWORD_MIN }) : t(rule.id)} (${rule.ok ? t("met") : t("unmet")})`}
        >
          <View
            style={{
              width: 16,
              height: 16,
              borderRadius: 8,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: rule.ok ? theme.colors.green : theme.colors.accBg,
            }}
          >
            <Icon name={rule.ok ? "check" : "close"} size={rule.ok ? 10 : 8} strokeWidth={rule.ok ? 3.8 : 4} tone={rule.ok ? "bg" : "redText"} />
          </View>
          <Text size={12.5} weight={600} tone={rule.ok ? "green" : "redText"}>
            {rule.id === "length" ? t("length", { min: PASSWORD_MIN }) : t(rule.id)}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** The strength bar: red until every rule passes, then green; its width eases unless less motion. */
export function StrengthBar({ score, ok }: { score: number; ok: boolean }) {
  const t = useTheme();
  const [width] = useState(() => new Animated.Value(score));
  useEffect(() => {
    if (t.reducedMotion) {
      width.setValue(score);
      return;
    }
    Animated.timing(width, { toValue: score, duration: 400, useNativeDriver: false }).start();
  }, [score, width, t.reducedMotion]);
  return (
    <View style={{ height: 6, borderRadius: t.radii.bar, backgroundColor: t.colors.line2, overflow: "hidden" }}>
      <Animated.View
        testID="password-strength"
        style={{
          position: "absolute",
          top: 0,
          bottom: 0,
          start: 0,
          borderRadius: t.radii.bar,
          backgroundColor: ok ? t.colors.green : t.colors.red,
          width: width.interpolate({ inputRange: [0, 100], outputRange: ["0%", "100%"] }),
        }}
      />
    </View>
  );
}

/** A section label of a field, with something on its end (the kind chip, "Mot de passe oublié ?"). */
export function FieldLabel({ children, end }: { children: string; end?: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 24 }}>
      <Text size={14} weight={700}>
        {children}
      </Text>
      {end}
    </View>
  );
}

/** A small round dot in a colour token (the "last used" mark, the unread chip). */
export function Dot({ tone, size = 6 }: { tone: "green" | "red"; size?: number }) {
  const t = useTheme();
  return <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.colors[tone] }} />;
}

