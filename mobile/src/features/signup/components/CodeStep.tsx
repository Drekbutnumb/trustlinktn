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
import { useEffect, type RefObject } from "react";
import { Pressable, TextInput, View } from "react-native";

import { CodeBoxes, ErrorBadge, Icon, OkBadge, Text, useToast } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { codeFromText } from "../data";
import { CODE_LENGTH, formatFullPhone } from "../rules";
import { useSignupFlow } from "../useSignupFlow";
import type { CodeState } from "../web/types";
import { formatClock, secondsUntil, useNow } from "../web/hooks/useNow";
import { AccountExists, isolate, Spinner, StepError, TextLink } from "./parts";

export function CodeStep({ inputRef }: { inputRef: RefObject<TextInput | null> }) {
  const t = useTranslations("signup.code");
  const tApp = useTranslations("app.signup");
  const th = useTheme();
  const toast = useToast();
  const { state, actions } = useSignupFlow();
  const now = useNow();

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
        <TextLink
          label={t("notMine")}
          onPress={actions.changeNumber}
          testID="code-not-mine"
          size={14.5}
        />
      </View>

      <CodeBoxes
        ref={inputRef}
        testID="code-boxes"
        inputTestID="signup-code"
        label={t("label")}
        hint={t("hint")}
        value={code}
        onChangeText={actions.setCode}
        length={CODE_LENGTH}
        state={codeState}
        attempt={state.attemptsLeft}
        readOnly={readOnly}
        size="lg"
        onFocus={() => actions.setFocus("code")}
        onBlur={() => actions.setFocus(null)}
      />

      <View
        accessibilityLiveRegion="polite"
        testID="code-status"
        style={{ minHeight: 24, justifyContent: "center" }}
      >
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
            aria-disabled={!canResend}
            aria-busy={state.sending}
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
              {state.sending
                ? t("resending")
                : resendIn > 0
                  ? t("resendIn", { time: formatClock(resendIn) })
                  : t("resend")}
            </Text>
          </Pressable>
        </View>
      )}

      <StepError code={state.formError} retryAt={state.rateLimitedUntil} />
    </View>
  );
}

function CodeStatus({
  codeState,
  attemptsLeft,
  expired,
}: {
  codeState: CodeState;
  attemptsLeft: number;
  expired: boolean;
}) {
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
