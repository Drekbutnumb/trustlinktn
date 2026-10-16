/**
 * Step 1, the number (website steps/PhoneStep.tsx, drawing "Votre numéro"): the +216 box with
 * the flag, the number typed as `22 123 456`, "Numéro complet" once it has 8 digits. The red
 * "Recevoir le code par SMS" sits in the screen's footer (`PhoneFooter`), above the keyboard;
 * the keyboard's "send" key sends too. Errors come from `POST /auth/signup/start`
 * (`phone_not_tunisian`, `invalid_identifier`, `rate_limited` with its countdown).
 */
import { router, type Href } from "expo-router";
import { useEffect, useRef } from "react";
import { TextInput, View } from "react-native";

import { Button, PhoneRow, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { editedPhone } from "../data";
import { cleanPhone, COUNTRY_PREFIX, formatPhone } from "../rules";
import { useSignupFlow } from "../useSignupFlow";
import { secondsUntil, useNow } from "../web/hooks/useNow";
import { StepError, TextLink, useForwardIcon } from "./parts";

/** Ready to send: a full number, nothing on its way, no rate-limit wait running. */
function usePhoneReady(): boolean {
  const { state, derived } = useSignupFlow();
  const now = useNow();
  const waiting =
    state.phoneError === "rate_limited" && secondsUntil(state.rateLimitedUntil, now) > 0;
  return derived.phoneValid && !state.sending && !waiting;
}

export function PhoneStep() {
  const t = useTranslations("signup.phone");
  const tHeader = useTranslations("header.signup");
  const tProfile = useTranslations("signup.profile");
  const th = useTheme();
  const { state, derived, actions } = useSignupFlow();
  const ready = usePhoneReady();
  const inputRef = useRef<TextInput>(null);

  // Opens ready to type (back on a number already typed: "Modifier", an expired session too).
  useEffect(() => {
    const id = setTimeout(() => inputRef.current?.focus(), 250);
    return () => clearTimeout(id);
  }, []);

  return (
    <View style={{ gap: 18 }}>
      <Text size={15.5} tone="muted">
        {t("intro")}
      </Text>
      <View style={{ gap: 10 }}>
        <Text size={14} weight={700}>
          {t("label")}
        </Text>
        {/* A phone number reads left to right in every language: +216 box first. */}
        <PhoneRow
          ref={inputRef}
          testID="signup-phone"
          label={t("label")}
          accessibilityHint={t("hint")}
          size="lg"
          flag
          prefix={COUNTRY_PREFIX}
          invalid={!!state.phoneError}
          enablesReturnKeyAutomatically
          placeholder={t("placeholder")}
          value={formatPhone(state.phone)}
          onChangeText={(raw) =>
            actions.setPhone(editedPhone(state.phone, raw, null, cleanPhone, formatPhone))
          }
          onSubmitEditing={() => {
            if (ready) void actions.sendCode();
          }}
          onFocus={() => actions.setFocus("phone")}
          onBlur={() => actions.setFocus(null)}
        />
        <View
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
          }}
        >
          <Text size={13} tone="muted" style={{ flex: 1 }}>
            {t("hint")}
          </Text>
          {derived.phoneValid ? (
            <View
              testID="phone-complete"
              style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
            >
              <View
                style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: th.colors.green }}
              />
              <Text size={13} weight={700}>
                {t("complete")}
              </Text>
            </View>
          ) : null}
        </View>
        <StepError code={state.phoneError} retryAt={state.rateLimitedUntil} />
      </View>
      {/* The website's header: "Déjà un compte ? Se connecter". */}
      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 4 }}>
        <Text size={14} tone="muted">
          {tHeader("haveAccount")}
        </Text>
        <TextLink
          label={tProfile("signIn")}
          onPress={() => router.replace("/sign-in" as Href)}
          testID="signup-sign-in"
        />
      </View>
    </View>
  );
}

/** The sticky "Recevoir le code par SMS". It looks off until the number is complete. */
export function PhoneFooter() {
  const t = useTranslations("signup.phone");
  const { state, actions } = useSignupFlow();
  const ready = usePhoneReady();
  const forward = useForwardIcon();
  return (
    <Button
      testID="signup-send-code"
      label={state.sending ? t("sending") : t("submit")}
      iconEnd={state.sending ? undefined : forward}
      loading={state.sending}
      size="xl"
      block
      aria-disabled={!ready}
      aria-busy={state.sending}
      style={ready ? undefined : { opacity: 0.5 }}
      onPress={() => {
        if (ready) void actions.sendCode();
      }}
    />
  );
}
