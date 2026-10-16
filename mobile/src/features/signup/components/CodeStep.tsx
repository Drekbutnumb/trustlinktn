/**
 * Step 2, the SMS code (website steps/CodeStep.tsx, drawing "Le code reçu par SMS"). Six boxes
 * drawn over one transparent input: typing, pasting and the phone's code autofill (Android's SMS
 * suggestion, iOS "From Messages", the browser's one-time-code) all land in the same field, and
 * the flow sends the code by itself at the 6th digit. States: checking, wrong (red boxes, shake,
 * a buzz, attempts left), locked (a new code is needed), ok ("Numéro confirmé"). Below: the expiry
 * clock and "Renvoyer", available 60 s after a send. The phone adds "Coller le code" (reads the
 * clipboard). A number that already has an account gets the sign-in notice in their place.
 */
import * as Clipboard from "expo-clipboard";
import { useEffect, useState, type RefObject } from "react";
import { Animated, Platform, Pressable, TextInput, View } from "react-native";

import { Icon, Text, useToast } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { codeFromText } from "../data";
import { CODE_LENGTH, formatFullPhone } from "../rules";
import { useSignupFlow } from "../useSignupFlow";
import type { CodeState } from "../web/types";
import { formatClock, secondsUntil, useNow } from "../web/hooks/useNow";
import { AccountExists, ErrorBadge, isolate, Spinner, StepError, TextLink } from "./parts";

const BOXES = Array.from({ length: CODE_LENGTH }, (_, index) => index);

/** The phone's code autofill: Android's SMS suggestion, iOS's, the browser's. */
const OTP_AUTOFILL = Platform.select({
  android: { autoComplete: "sms-otp" as const },
  ios: { autoComplete: "one-time-code" as const, textContentType: "oneTimeCode" as const },
  default: { autoComplete: "one-time-code" as const },
});

export function CodeStep({ inputRef }: { inputRef: RefObject<TextInput | null> }) {
  const t = useTranslations("signup.code");
  const tApp = useTranslations("app.signup");
  const th = useTheme();
  const toast = useToast();
  const { state, actions } = useSignupFlow();
  const now = useNow();
  const [focused, setFocused] = useState(false);
  const shake = useState(() => new Animated.Value(0))[0];

  const { code, codeState } = state;
  const expiresIn = secondsUntil(state.codeExpiresAt, now);
  const resendIn = secondsUntil(state.resendAt, now);
  const rateWait = secondsUntil(state.rateLimitedUntil, now);
  const canResend = resendIn === 0 && rateWait === 0 && !state.sending;
  const readOnly = codeState === "checking" || codeState === "ok" || codeState === "locked";
  const expired = state.codeExpiresAt !== null && expiresIn === 0;

  // The SMS was just sent: the field is ready to type or paste into.
  useEffect(() => {
    const id = setTimeout(() => inputRef.current?.focus(), 250);
    return () => clearTimeout(id);
  }, [inputRef]);

  // Wrong code: the six boxes shake (drawing .tl-shake), once per attempt.
  useEffect(() => {
    if (codeState !== "wrong" || th.reducedMotion) return;
    shake.setValue(0);
    const step = (toValue: number) => Animated.timing(shake, { toValue, duration: 90, useNativeDriver: true });
    Animated.sequence([step(-7), step(6), step(-4), step(3), step(0)]).start();
  }, [codeState, state.attemptsLeft, shake, th.reducedMotion]);

  async function resend() {
    if (!canResend) return;
    await actions.resendCode();
    inputRef.current?.focus();
  }

  async function paste() {
    const text = await Clipboard.getStringAsync().catch(() => "");
    const found = codeFromText(text ?? "", CODE_LENGTH);
    if (found) actions.setCode(found);
    else toast.show(tApp("pasteNone"), "info");
  }

  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", columnGap: 4 }}>
        <Text size={15.5} tone="muted">
          {t.rich("sentTo", {
            phone: formatFullPhone(state.phone),
            num: (chunks) => (
              <Text face="mono" size={15} weight={600}>
                {isolate(chunks)}
              </Text>
            ),
          })}
        </Text>
        <TextLink label={t("notMine")} onPress={actions.changeNumber} testID="code-not-mine" size={14.5} />
      </View>

      <Animated.View
        testID="code-boxes"
        style={{ flexDirection: "row", gap: 8, direction: "ltr", transform: [{ translateX: shake }] }}
      >
        {BOXES.map((index) => {
          const digit = code[index] ?? "";
          const active = focused && codeState === "idle" && index === code.length;
          return <CodeBox key={index} digit={digit} active={active} codeState={codeState} />;
        })}
        <TextInput
          ref={inputRef}
          testID="signup-code"
          accessibilityLabel={t("label")}
          accessibilityHint={t("hint")}
          keyboardType="number-pad"
          inputMode="numeric"
          {...OTP_AUTOFILL}
          maxLength={CODE_LENGTH}
          caretHidden
          contextMenuHidden={false}
          editable={!readOnly}
          value={code}
          onChangeText={actions.setCode}
          onFocus={() => {
            setFocused(true);
            actions.setFocus("code");
          }}
          onBlur={() => {
            setFocused(false);
            actions.setFocus(null);
          }}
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

      <View accessibilityLiveRegion="polite" testID="code-status" style={{ minHeight: 24, justifyContent: "center" }}>
        <CodeStatus codeState={codeState} attemptsLeft={state.attemptsLeft} expired={expired} />
      </View>

      {readOnly ? null : (
        <Pressable
          testID="code-paste"
          accessibilityRole="button"
          onPress={() => void paste()}
          style={({ pressed }) => ({
            flexDirection: "row",
            alignItems: "center",
            alignSelf: "flex-start",
            gap: 8,
            height: 40,
            paddingHorizontal: 14,
            borderRadius: th.radii.md,
            borderWidth: 1,
            borderColor: th.colors.line,
            backgroundColor: pressed ? th.colors.panel2 : "transparent",
          })}
        >
          <Icon name="clipboard" size={16} tone="muted" />
          <Text size={13.5} weight={700}>
            {tApp("paste")}
          </Text>
        </Pressable>
      )}

      {state.accountExists ? (
        <AccountExists />
      ) : (
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            paddingHorizontal: 14,
            paddingVertical: 10,
            borderRadius: th.radii.md,
            backgroundColor: th.colors.panel2,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 }}>
            <Icon name="timer" size={16} strokeWidth={2.2} tone="muted" />
            <Text size={14} tone="muted">
              {t.rich("expiresIn", {
                time: formatClock(expiresIn),
                mono: (chunks) => (
                  <Text face="mono" size={14} weight={600}>
                    {chunks}
                  </Text>
                ),
              })}
            </Text>
          </View>
          <Pressable
            testID="code-resend"
            accessibilityRole="button"
            accessibilityState={{ disabled: !canResend, busy: state.sending }}
            onPress={() => void resend()}
            style={({ pressed }) => ({
              flexDirection: "row",
              alignItems: "center",
              gap: 8,
              minHeight: 44,
              paddingHorizontal: 14,
              borderRadius: th.radii.pill,
              borderWidth: 1,
              borderColor: th.colors.lineHi,
              opacity: canResend ? (pressed ? 0.7 : 1) : 0.5,
            })}
          >
            {state.sending ? <Spinner /> : null}
            <Text size={13.5} weight={700}>
              {state.sending ? t("resending") : resendIn > 0 ? t("resendIn", { time: formatClock(resendIn) }) : t("resend")}
            </Text>
          </Pressable>
        </View>
      )}

      <StepError code={state.formError} retryAt={state.rateLimitedUntil} />
    </View>
  );
}

function CodeBox({ digit, active, codeState }: { digit: string; active: boolean; codeState: CodeState }) {
  const th = useTheme();
  const border =
    codeState === "wrong" || codeState === "locked"
      ? th.colors.red
      : codeState === "ok"
        ? th.colors.green
        : active
          ? th.colors.red
          : digit
            ? th.colors.lineHi
            : th.colors.line;
  return (
    <View
      style={{
        flex: 1,
        minWidth: 0,
        height: 62,
        borderRadius: th.radii.tile,
        borderWidth: active ? 2 : 1,
        borderColor: border,
        backgroundColor: th.colors.input,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {digit ? (
        <Text face="mono" weight={600} size={28} lineHeight={34}>
          {digit}
        </Text>
      ) : active ? (
        <View style={{ width: 2, height: 28, backgroundColor: th.colors.redText }} />
      ) : null}
    </View>
  );
}

function CodeStatus({ codeState, attemptsLeft, expired }: { codeState: CodeState; attemptsLeft: number; expired: boolean }) {
  const t = useTranslations("signup.code");
  const row = { flexDirection: "row" as const, alignItems: "center" as const, gap: 8 };
  switch (codeState) {
    case "checking":
      return (
        <View style={row}>
          <Spinner />
          <Text size={14} weight={600}>
            {t("checking")}
          </Text>
        </View>
      );
    case "wrong":
      return (
        <View style={row} accessibilityRole="alert">
          <ErrorBadge />
          <Text size={14} weight={700} tone="redText" style={{ flexShrink: 1 }}>
            {t("wrong", { count: attemptsLeft })}
          </Text>
        </View>
      );
    case "locked":
      return (
        <View style={row} accessibilityRole="alert">
          <ErrorBadge />
          <Text size={14} weight={700} tone="redText" style={{ flexShrink: 1 }}>
            {t("locked")}
          </Text>
        </View>
      );
    case "ok":
      return (
        <View style={row}>
          <OkBadge />
          <Text size={14} weight={700}>
            {t("ok")}
          </Text>
        </View>
      );
    case "idle":
      return expired ? (
        <Text size={14} weight={600} tone="redText">
          {t("expired")}
        </Text>
      ) : (
        <Text size={14} tone="muted">
          {t("hint")}
        </Text>
      );
  }
}

function OkBadge() {
  const th = useTheme();
  return (
    <View
      style={{
        width: 20,
        height: 20,
        borderRadius: 10,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: th.colors.green,
      }}
    >
      <Icon name="check" size={12} strokeWidth={3.4} tone="bg" />
    </View>
  );
}
