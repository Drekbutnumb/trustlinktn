/**
 * "Mot de passe oublié" (the website's ForgotFlow), in the card in place of the tabs:
 * "← Retour à la connexion" and three progress bars, then three steps under
 * "MOT DE PASSE OUBLIÉ · ÉTAPE n/3":
 *   1. the number (`POST /auth/password/reset/start`, Tunisian numbers only);
 *   2. the SMS code (`…/reset/verify` -> a single-use reset token), the same boxes as the
 *      "Code SMS" tab; "changer" goes back to the number, a new code a minute after the last;
 *   3. the new password (`POST /auth/password/reset`): signed in right after, every other device
 *      signed out. An expired reset token goes back to step 1 ("Session expirée").
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, TextInput, View } from "react-native";

import { Icon, Label, PasswordField, Text, Title } from "@/components/ui";
import { useAppLocale, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { getMe, passwordReset, passwordResetStart, passwordResetVerify, toApiError } from "../api";
import { checkNewPassword, PASSWORD_MIN } from "../web/components/forgot/password";
import { formatFullPhone } from "../web/components/sms/phone";
import { secondsUntil, useNow } from "../web/components/sms/time";
import type { OnDemoTarget } from "../web/components/sms/types";
import { useCodeChallenge, type CodeChallenge } from "../web/components/sms/useCodeChallenge";
import { useDemoTarget } from "../web/components/sms/useDemoTarget";
import { useFooterAction } from "./FooterAction";
import {
  CodeBoxes,
  CodeStatus,
  ErrorLine,
  InlineLink,
  NoAccount,
  PasswordRules,
  PhoneRow,
  StrengthBar,
} from "./parts";

export interface ForgotFlowProps {
  onSignedIn: () => void;
  onBack: () => void;
  onDemoTarget: OnDemoTarget;
}

type ForgotStep = "phone" | "code" | "new";

const STEPS: readonly ForgotStep[] = ["phone", "code", "new"];
/** "Code confirmé" before the new password step opens. */
const CODE_OK_MS = 700;
/** The code lifetime when the API did not say it (backend: 300 s). */
const DEFAULT_TTL_SECONDS = 300;
/** A new code can be asked for a minute after the last one. */
const RESEND_SECONDS = 60;

export function ForgotFlow({ onSignedIn, onBack, onDemoTarget }: ForgotFlowProps) {
  const t = useTranslations("signin.forgot");
  const tsms = useTranslations("signin.sms");
  const theme = useTheme();
  const { rtl } = useAppLocale();
  const [resetToken, setResetToken] = useState<string | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveRetryAt, setSaveRetryAt] = useState<number | null>(null);

  const signedIn = useRef(onSignedIn);
  useEffect(() => {
    signedIn.current = onSignedIn;
  });
  const openTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (openTimer.current) clearTimeout(openTimer.current);
    };
  }, []);

  const challenge = useCodeChallenge({
    send: (phone) => passwordResetStart(phone),
    verify: async (phone, code) => {
      const res = await passwordResetVerify(phone, code);
      setResetToken(res.reset_token);
      openTimer.current = setTimeout(() => setNewOpen(true), CODE_OK_MS);
    },
  });
  const { state: s, changeNumber, setCode } = challenge;
  const step: ForgotStep = newOpen && resetToken ? "new" : s.step;
  const index = STEPS.indexOf(step);

  const canFill =
    step === "code" &&
    (s.codeState === "idle" || s.codeState === "wrong") &&
    s.codeError !== "no_account";
  useDemoTarget(onDemoTarget, challenge.e164, canFill ? setCode : null);

  const restart = useCallback(
    (reason: string | null) => {
      if (openTimer.current) clearTimeout(openTimer.current);
      setResetToken(null);
      setNewOpen(false);
      setSaveError(null);
      setNotice(reason);
      changeNumber();
    },
    [changeNumber],
  );

  async function save(password: string) {
    if (!resetToken || saving) return;
    setSaving(true);
    setSaveError(null);
    try {
      await passwordReset(resetToken, password);
    } catch (error) {
      if (!alive.current) return;
      const e = toApiError(error);
      setSaving(false);
      if (e.code === "reset_token_invalid") {
        restart(e.code);
        return;
      }
      setSaveError(e.code);
      setSaveRetryAt(e.retryAfterSeconds ? Date.now() + e.retryAfterSeconds * 1000 : null);
      return;
    }
    try {
      await getMe();
    } catch {
      // Signed in (the token is stored): the profile loads again with the next screen.
    }
    if (alive.current) setSaving(false);
    signedIn.current();
  }

  return (
    <View testID="forgot-flow" style={{ gap: 20 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Pressable
          testID="forgot-back"
          accessibilityRole="button"
          onPress={onBack}
          hitSlop={6}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 6,
            minHeight: 44,
            paddingEnd: 10,
          }}
        >
          <Icon name={rtl ? "arrowRight" : "arrowLeft"} size={15} strokeWidth={2.4} tone="muted" />
          <Text size={13.5} weight={700} tone="muted">
            {t("back")}
          </Text>
        </Pressable>
        <View
          style={{ flexDirection: "row", gap: 5 }}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          {STEPS.map((id, i) => (
            <View
              key={id}
              style={{
                width: 20,
                height: 3,
                borderRadius: 2,
                backgroundColor:
                  i < index
                    ? theme.colors.green
                    : i === index
                      ? theme.colors.red
                      : theme.colors.line,
              }}
            />
          ))}
        </View>
      </View>

      <View style={{ gap: 6 }}>
        <Label tone="redText" weight={600}>
          {t("eyebrow", { n: index + 1, total: STEPS.length })}
        </Label>
        <Title size={28} accessibilityRole="header">
          {t(`steps.${step}.title`)}
        </Title>
        <Text size={14} tone="muted" lineHeight={22}>
          {step === "code"
            ? t.rich("steps.code.sub", {
                phone: formatFullPhone(s.digits),
                minutes: Math.max(1, Math.round((s.ttlSeconds ?? DEFAULT_TTL_SECONDS) / 60)),
                num: (chunks) => (
                  <Text face="mono" size={14} style={{ writingDirection: "ltr" }}>
                    {chunks}
                  </Text>
                ),
                change: (chunks) => (
                  <InlineLink onPress={changeNumber} label={tsms("changeLabel")}>
                    {chunks}
                  </InlineLink>
                ),
              })
            : step === "new"
              ? t("steps.new.sub", { min: PASSWORD_MIN })
              : t("steps.phone.sub")}
        </Text>
      </View>

      {step === "phone" ? (
        <PhoneStep challenge={challenge} notice={notice} onSend={() => setNotice(null)} />
      ) : step === "code" ? (
        <CodeStep challenge={challenge} />
      ) : (
        <NewPasswordStep
          phone={s.digits}
          e164={challenge.e164 ?? ""}
          saving={saving}
          error={saveError}
          retryAt={saveRetryAt}
          onSubmit={(password) => void save(password)}
          onEdit={() => setSaveError(null)}
        />
      )}
    </View>
  );
}

function PhoneStep({
  challenge,
  notice,
  onSend,
}: {
  challenge: CodeChallenge;
  notice: string | null;
  onSend: () => void;
}) {
  const t = useTranslations("signin.forgot");
  const now = useNow();
  const { state: s } = challenge;
  const waiting = s.phoneError === "rate_limited" && secondsUntil(s.rateLimitedUntil, now) > 0;
  const ready = challenge.phoneValid && !s.sending && !waiting;
  const error = s.phoneError ?? notice;

  const send = () => {
    if (!ready) return;
    onSend();
    void challenge.send();
  };

  useFooterAction({
    testID: "forgot-send",
    label: s.sending ? t("sending") : t("submit"),
    ready,
    busy: s.sending,
    onPress: send,
  });

  return (
    <View style={{ gap: 14 }}>
      <PhoneRow
        testID="forgot-phone"
        label={t("phoneLabel")}
        digits={s.digits}
        onChange={challenge.setPhone}
        placeholder={t("phonePlaceholder")}
        // Opening "Mot de passe oublié" moves the focus here (the link that opened it is gone).
        focus
        invalid={Boolean(error)}
        onSubmit={send}
      />
      <ErrorLine code={error} retryAt={s.rateLimitedUntil} />
    </View>
  );
}

function CodeStep({ challenge }: { challenge: CodeChallenge }) {
  const t = useTranslations("signin.forgot");
  const now = useNow();
  const { state: s } = challenge;
  const noAccount = s.codeError === "no_account";
  const expired = s.expiresAt !== null && secondsUntil(s.expiresAt, now) === 0;
  const waiting = s.codeError === "rate_limited" && secondsUntil(s.rateLimitedUntil, now) > 0;
  const readOnly =
    s.codeState === "checking" || s.codeState === "ok" || s.codeState === "locked" || noAccount;
  const sentAt =
    s.expiresAt === null ? null : s.expiresAt - (s.ttlSeconds ?? DEFAULT_TTL_SECONDS) * 1000;
  const resendIn = sentAt === null ? 0 : secondsUntil(sentAt + RESEND_SECONDS * 1000, now);

  useFooterAction(null);

  return (
    <View style={{ gap: 12 }}>
      <CodeBoxes
        label={t("codeLabel")}
        code={s.code}
        codeState={s.codeState}
        onChange={challenge.setCode}
        readOnly={readOnly}
      />
      {noAccount ? (
        <NoAccount onChangeNumber={challenge.changeNumber} />
      ) : (
        <>
          <CodeStatus
            codeState={s.codeState}
            attemptsLeft={s.attemptsLeft}
            expired={expired}
            hint={null}
            checkingLabel={t("checking")}
            hasError={Boolean(s.codeError)}
            onResend={() => void challenge.resend()}
            sending={s.sending}
            waiting={waiting}
            resendIn={resendIn}
          />
          <ErrorLine code={s.codeError} retryAt={s.rateLimitedUntil} />
        </>
      )}
    </View>
  );
}

interface NewPasswordStepProps {
  phone: string;
  e164: string;
  saving: boolean;
  error: string | null;
  retryAt: number | null;
  onSubmit: (password: string) => void;
  onEdit: () => void;
}

/**
 * Step 3: the new password with its padlock and eye, the strength bar, the three rules and
 * "Enregistrer et me connecter" in the footer. The account's number sits in a hidden username
 * field, so the phone's password manager saves the new password for the right account.
 */
function NewPasswordStep({
  phone,
  e164,
  saving,
  error,
  retryAt,
  onSubmit,
  onEdit,
}: NewPasswordStepProps) {
  const t = useTranslations("signin.forgot");
  const tp = useTranslations("signin.password");
  const [password, setPassword] = useState("");
  const check = checkNewPassword(password, phone);
  const ready = check.allOk && !saving;

  useFooterAction({
    testID: "forgot-save",
    label: saving ? t("saving") : t("save"),
    ready,
    busy: saving,
    onPress: () => onSubmit(password),
  });

  return (
    <View style={{ gap: 12 }}>
      <TextInput
        value={e164}
        editable={false}
        textContentType="username"
        autoComplete="username"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        pointerEvents="none"
        style={{ position: "absolute", width: 1, height: 1, opacity: 0 }}
      />
      <PasswordField
        testID="forgot-password"
        accessibilityLabel={t("passwordLabel")}
        placeholder={t("passwordPlaceholder")}
        value={password}
        onChangeText={(value) => {
          setPassword(value);
          onEdit();
        }}
        // Arrives right after the code was accepted: ready to type.
        autoFocus
        isNew
        borderTone={!password ? "line" : check.allOk ? "green" : "red"}
        showLabel={tp("show")}
        hideLabel={tp("hide")}
        returnKeyType="done"
        onSubmitEditing={() => {
          if (ready) onSubmit(password);
        }}
      />
      <ErrorLine code={error} retryAt={retryAt} />
      <StrengthBar score={check.score} ok={check.allOk} />
      <PasswordRules rules={check.rules} />
    </View>
  );
}
