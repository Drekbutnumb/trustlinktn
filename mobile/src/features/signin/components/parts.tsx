import { router, type Href } from "expo-router";
import { useEffect, useRef, type ReactNode } from "react";
import { ActivityIndicator, TextInput, View } from "react-native";

import {
  Button,
  CodeBoxes as KitCodeBoxes,
  ErrorBadge,
  ErrorLine as KitErrorLine,
  Icon,
  OkBadge,
  PhoneRow as KitPhoneRow,
  ProgressFill,
  Text,
} from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { ROUTES } from "@/lib/routes";
import { useTheme } from "@/theme";

import { caretAfterEdit } from "../data";
import { haptic } from "../hooks";
import { signinErrorKey } from "../web/components/sms/errors";
import { CODE_LENGTH, COUNTRY_PREFIX, formatPhone } from "../web/components/sms/phone";
import { formatClock, secondsUntil, useNow } from "../web/components/sms/time";
import type { CodeState } from "../web/components/sms/types";
import { PASSWORD_MIN, type NewPasswordRule } from "../web/components/forgot/password";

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

export interface CodeBoxesProps {
  label: string;
  code: string;
  codeState: CodeState;
  onChange: (value: string) => void;
  readOnly: boolean;
}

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

function ErrorFrame({ children }: { children: ReactNode }) {
  return <KitErrorLine testID="signin-error">{children}</KitErrorLine>;
}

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

export function NoAccount({ onChangeNumber }: { onChangeNumber: () => void }) {
  const t = useTranslations("signin.sms.noAccount");
  const theme = useTheme();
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
        iconEnd="arrowRight"
        onPress={() => router.push(ROUTES.signUp as Href)}
      />
      <Button label={t("change")} variant="outline" size="lg" block onPress={onChangeNumber} />
    </View>
  );
}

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

export function StrengthBar({ score, ok }: { score: number; ok: boolean }) {
  const t = useTheme();
  return (
    <View
      style={{
        height: 6,
        borderRadius: t.radii.bar,
        backgroundColor: t.colors.line2,
        overflow: "hidden",
      }}
    >
      <ProgressFill
        testID="password-strength"
        value={score / 100}
        color={ok ? t.colors.green : t.colors.red}
        radius={t.radii.bar}
        duration={400}
      />
    </View>
  );
}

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

export function Dot({ tone, size = 6 }: { tone: "green" | "red"; size?: number }) {
  const t = useTheme();
  return (
    <View
      style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: t.colors[tone] }}
    />
  );
}
