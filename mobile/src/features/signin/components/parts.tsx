/**
 * The small parts the "Code SMS" tab, "Mot de passe oublié" and the password tab share (the
 * website's components/sms/* and forgot/PasswordRules), drawn for touch: the "+216" number row and
 * the six code boxes (the kit's, with the sign-in's number and buzz), the status line under them,
 * the red error lines and box, the "no account" notice, the rules and the strength bar. The
 * password field, the badges and the brand pieces come from the kit.
 */
import { router, type Href } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, Animated, TextInput, View } from "react-native";

import {
  Button,
  CodeBoxes as KitCodeBoxes,
  ErrorBadge,
  ErrorLine as KitErrorLine,
  Icon,
  OkBadge,
  PhoneRow as KitPhoneRow,
  Text,
} from "@/components/ui";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { caretAfterEdit } from "../data";
import { haptic } from "../hooks";
import { signinErrorKey } from "../web/components/sms/errors";
import { CODE_LENGTH, COUNTRY_PREFIX, formatPhone } from "../web/components/sms/phone";
import { formatClock, secondsUntil, useNow } from "../web/components/sms/time";
import type { CodeState } from "../web/components/sms/types";
import { PASSWORD_MIN, type NewPasswordRule } from "../web/components/forgot/password";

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

/** The kit's "+216" row with the sign-in's number: typed as `22 123 456`, focused when asked. */
export function PhoneRow({
  digits,
  onChange,
  placeholder,
  label,
  flag = false,
  focus = false,
  invalid = false,
  onSubmit,
  testID,
}: PhoneRowProps) {
  const ref = useRef<TextInput>(null);
  useEffect(() => {
    if (focus) ref.current?.focus();
  }, [focus]);
  return (
    <KitPhoneRow
      ref={ref}
      testID={testID}
      label={label}
      value={formatPhone(digits)}
      onChangeText={(raw) => onChange(raw, caretAfterEdit(digits, raw))}
      placeholder={placeholder}
      prefix={COUNTRY_PREFIX}
      flag={flag}
      invalid={invalid}
      onSubmitEditing={onSubmit}
    />
  );
}

/* ---------------------------------------------------------------- code boxes */

export interface CodeBoxesProps {
  label: string;
  code: string;
  codeState: CodeState;
  onChange: (value: string) => void;
  readOnly: boolean;
}

/**
 * The kit's code boxes on the sign-in card: the phone fills them from the SMS by itself, the flow
 * sends the code at the 6th digit. A wrong code buzzes; an accepted one buzzes softly.
 */
export function CodeBoxes({ label, code, codeState, onChange, readOnly }: CodeBoxesProps) {
  useEffect(() => {
    if (codeState === "wrong" || codeState === "locked") haptic("error");
    else if (codeState === "ok") haptic("success");
  }, [codeState]);
  return (
    <KitCodeBoxes
      label={label}
      value={code}
      onChangeText={onChange}
      length={CODE_LENGTH}
      state={codeState}
      readOnly={readOnly}
      size="md"
      autoFocus
      inputTestID="code-input"
    />
  );
}

/* ---------------------------------------------------------------- errors */

function ErrorFrame({ children }: { children: ReactNode }) {
  return <KitErrorLine testID="signin-error">{children}</KitErrorLine>;
}

/** `signin.errors.<code>`, or the `rate_limited` countdown when the API said when to retry. */
export function ErrorLine({
  code,
  retryAt = null,
}: {
  code: string | null;
  retryAt?: number | null;
}) {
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
export function InlineLink({
  children,
  onPress,
  label,
  size = 14,
}: {
  children: ReactNode;
  onPress: () => void;
  label?: string;
  size?: number;
}) {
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
export function CodeStatus({
  codeState,
  attemptsLeft,
  expired,
  hint,
  checkingLabel,
  hasError,
  onResend,
  sending,
  waiting,
  resendIn,
}: CodeStatusProps) {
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
        <OkBadge />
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
            sending
              ? t("resending")
              : coolingDown
                ? t("resendIn", { time: formatClock(resendIn ?? 0) })
                : t("resend")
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
            <Icon
              name={rule.ok ? "check" : "close"}
              size={rule.ok ? 10 : 8}
              strokeWidth={rule.ok ? 3.8 : 4}
              tone={rule.ok ? "bg" : "redText"}
            />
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
    <View
      style={{
        height: 6,
        borderRadius: t.radii.bar,
        backgroundColor: t.colors.line2,
        overflow: "hidden",
      }}
    >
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
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        minHeight: 24,
      }}
    >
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
  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.colors[tone] }}
    />
  );
}
