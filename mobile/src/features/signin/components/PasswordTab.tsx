import { useEffect, useRef, useState } from "react";
import { Platform, TextInput, View } from "react-native";

import { TunisiaFlag } from "@/components/brand";
import { Icon, PasswordField, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";
import { fontFamily } from "@/theme/fonts";

import { getMe, loginWithPassword, toApiError } from "../api";
import { identifierForApi, identifierKind, isIdentifierReady, MIN_PASSWORD_LENGTH } from "../data";
import { haptic } from "../hooks";
import { useSecondsLeft, waitFor, type Wait } from "../web/hooks/useSecondsLeft";
import { signinErrorKey } from "../web/components/sms/errors";
import { COUNTRY_PREFIX } from "../web/components/sms/phone";
import { formatClock } from "../web/components/sms/time";
import { staffChallengeOf, type StaffChallenge } from "../web/components/card/staff";
import { useFooterAction } from "./FooterAction";
import { Dot, ErrorBox, FieldLabel, InlineLink } from "./parts";
import { StaffStep } from "./StaffStep";

export interface PasswordTabProps {
  onSignedIn: (restored?: boolean) => void;
  onForgot: () => void;
  onUseSms: () => void;
  onRefused: () => void;
  onErrorShown: (shown: boolean) => void;
}

export function PasswordTab({
  onSignedIn,
  onForgot,
  onUseSms,
  onRefused,
  onErrorShown,
}: PasswordTabProps) {
  const t = useTranslations("signin");
  const theme = useTheme();
  const passwordRef = useRef<TextInput>(null);

  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wait, setWait] = useState<Wait | null>(null);
  const [identFocused, setIdentFocused] = useState(false);
  const [staff, setStaff] = useState<StaffChallenge | null>(null);
  const [staffBusy, setStaffBusy] = useState(false);

  const secondsLeft = useSecondsLeft(wait);
  const locked = secondsLeft > 0;
  const kind = identifierKind(identifier);
  const ready =
    isIdentifierReady(identifier) && password.length >= MIN_PASSWORD_LENGTH && !busy && !locked;
  const shownError = error === "rate_limited" && wait && !locked ? null : error;
  const errorShown = shownError !== null;
  const errorShownRef = useRef(onErrorShown);
  useEffect(() => {
    errorShownRef.current = onErrorShown;
  });
  useEffect(() => {
    errorShownRef.current(errorShown);
  }, [errorShown]);
  useEffect(() => () => errorShownRef.current(false), []);

  function onIdentifier(value: string) {
    setIdentifier(value);
    setError(null);
    setWait(null);
  }

  function onPassword(value: string) {
    setPassword(value);
    if (!locked) setError(null);
  }

  async function submit() {
    if (!ready) return;
    setBusy(true);
    setError(null);
    let restored = false;
    try {
      const tokens = await loginWithPassword(identifierForApi(identifier), password);
      restored = tokens.deletion_cancelled === true;
    } catch (failure) {
      const { code, retryAfterSeconds, details } = toApiError(failure);
      setBusy(false);
      const challenge = staffChallengeOf(code, details);
      if (challenge) {
        setStaff(challenge);
        return;
      }
      setError(code);
      onRefused();
      haptic("error");
      if (code === "rate_limited" && retryAfterSeconds) setWait(waitFor(retryAfterSeconds));
      if (code === "invalid_credentials") {
        setPassword("");
        passwordRef.current?.focus();
      }
      return;
    }
    try {
      await getMe();
    } catch {}
    onSignedIn(restored);
  }

  useFooterAction(
    staff
      ? {
          testID: "staff-back",
          label: t("staff.back"),
          ready: !staffBusy,
          onPress: () => {
            setStaff(null);
            setPassword("");
          },
        }
      : {
          testID: "signin-submit",
          label: locked
            ? t("password.retryIn", { time: formatClock(secondsLeft) })
            : t("password.submit"),
          ready,
          busy,
          iconEnd: "arrowRight",
          onPress: () => void submit(),
        },
  );

  if (staff) {
    return (
      <StaffStep challenge={staff} onSignedIn={() => onSignedIn(false)} onBusy={setStaffBusy} />
    );
  }

  const invalid = shownError !== null;
  const identBorder = invalid
    ? theme.colors.redText
    : identFocused
      ? theme.colors.lineHi
      : theme.colors.line;

  return (
    <View style={{ gap: 16 }} testID="password-tab">
      <View style={{ gap: 8 }}>
        <FieldLabel
          end={
            kind !== "none" ? (
              <View
                testID="ident-kind"
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 5,
                  height: 22,
                  paddingHorizontal: 9,
                  borderRadius: 11,
                  borderWidth: 1,
                  borderColor: theme.colors.line,
                  backgroundColor: theme.colors.panel2,
                }}
              >
                <Dot tone="green" />
                <Text size={11.5} weight={700} tone="muted">
                  {t(`password.identifier.${kind}`)}
                </Text>
              </View>
            ) : null
          }
        >
          {t("password.identifier.label")}
        </FieldLabel>
        <View style={{ justifyContent: "center", direction: "ltr" }}>
          {kind === "phone" ? (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                start: 10,
                zIndex: 1,
                height: 32,
                paddingHorizontal: 8,
                borderRadius: 7,
                backgroundColor: theme.colors.panel2,
                flexDirection: "row",
                alignItems: "center",
                gap: 6,
              }}
            >
              <TunisiaFlag width={18} />
              <Text face="mono" weight={600} size={13.5}>
                {COUNTRY_PREFIX}
              </Text>
            </View>
          ) : (
            <View pointerEvents="none" style={{ position: "absolute", start: 14, zIndex: 1 }}>
              <Icon name={kind === "email" ? "mail" : "user"} size={17} tone="faint" />
            </View>
          )}
          <TextInput
            testID="signin-identifier"
            accessibilityLabel={t("password.identifier.label")}
            value={identifier}
            onChangeText={onIdentifier}
            placeholder={t("password.identifier.placeholder")}
            placeholderTextColor={theme.colors.faint}
            selectionColor={theme.colors.red}
            autoCapitalize="none"
            autoCorrect={false}
            spellCheck={false}
            keyboardType={Platform.OS === "web" ? "default" : "email-address"}
            textContentType="username"
            autoComplete="username"
            returnKeyType="next"
            onSubmitEditing={() => passwordRef.current?.focus()}
            submitBehavior="submit"
            onFocus={() => setIdentFocused(true)}
            onBlur={() => setIdentFocused(false)}
            style={{
              height: 50,
              paddingStart: kind === "phone" ? 92 : 42,
              paddingEnd: 14,
              borderRadius: theme.radii.md,
              borderWidth: 1,
              borderColor: identBorder,
              backgroundColor: theme.colors.input,
              color: theme.colors.text,
              fontFamily: fontFamily(kind === "phone" ? "mono" : "sans", 400, false),
              fontSize: 16,
              textAlign: "left",
            }}
          />
        </View>
      </View>

      <View style={{ gap: 8 }}>
        <FieldLabel
          end={
            <Text
              testID="forgot"
              accessibilityRole="button"
              weight={700}
              size={13}
              onPress={onForgot}
              suppressHighlighting
              style={{
                paddingVertical: 10,
                paddingStart: 12,
                textDecorationLine: "underline",
                textDecorationColor: theme.colors.red,
              }}
            >
              {t("password.forgot")}
            </Text>
          }
        >
          {t("password.label")}
        </FieldLabel>
        <PasswordField
          ref={passwordRef}
          testID="signin-password"
          accessibilityLabel={t("password.label")}
          value={password}
          onChangeText={onPassword}
          borderTone={invalid ? "red" : "line"}
          showLabel={t("password.show")}
          hideLabel={t("password.hide")}
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
        />
      </View>

      {shownError ? <PasswordError code={shownError} locked={locked} onUseSms={onUseSms} /> : null}
    </View>
  );
}

function PasswordError({
  code,
  locked,
  onUseSms,
}: {
  code: string;
  locked: boolean;
  onUseSms: () => void;
}) {
  const t = useTranslations("signin");
  if (code === "invalid_credentials") {
    return <ErrorBox title={t("errors.invalid_credentials")}>{t("password.neutral")}</ErrorBox>;
  }
  if (code === "rate_limited" && locked) {
    return (
      <ErrorBox title={t("password.locked.title")}>
        {t.rich("password.locked.text", {
          sms: (chunks) => (
            <InlineLink onPress={onUseSms} size={12.5}>
              {chunks}
            </InlineLink>
          ),
        })}
      </ErrorBox>
    );
  }
  return <ErrorBox title={t(`errors.${signinErrorKey(code)}`)} />;
}
