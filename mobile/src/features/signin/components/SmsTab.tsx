/**
 * The "Code SMS" tab (the website's SmsTab): the "+216" box and the number typed as
 * `22 123 456`, "Recevoir le code" (`POST /auth/otp/request`), then "Code envoyé au +216 … ·
 * changer" and the six boxes, sent by themselves at the 6th digit (`POST /auth/otp/verify`). On
 * a phone the code fills itself from the SMS. A wrong code turns the boxes red with the attempts
 * left, too many tries ask for a new code, a number without an account is offered the sign-up.
 * The flow itself is the website's (`useCodeChallenge`, synced).
 */
import { useEffect, useRef } from "react";
import { View } from "react-native";

import { Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";

import { getMe, requestOtp, verifyOtp } from "../api";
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
  FieldLabel,
  InlineLink,
  NoAccount,
  PhoneRow,
} from "./parts";

export interface SmsTabProps {
  onSignedIn: (restored?: boolean) => void;
  onDemoTarget: OnDemoTarget;
}

export function SmsTab({ onSignedIn, onDemoTarget }: SmsTabProps) {
  const signedIn = useRef(onSignedIn);
  useEffect(() => {
    signedIn.current = onSignedIn;
  });

  const challenge = useCodeChallenge({
    send: (phone) => requestOtp(phone),
    verify: async (phone, code) => {
      const tokens = await verifyOtp(phone, code);
      try {
        await getMe();
      } catch {
        // Signed in (the token is stored): the profile loads again with the next screen.
      }
      signedIn.current(tokens?.deletion_cancelled === true);
    },
  });
  const { state: s, setCode } = challenge;

  const canFill =
    s.step === "code" &&
    (s.codeState === "idle" || s.codeState === "wrong") &&
    s.codeError !== "no_account";
  useDemoTarget(onDemoTarget, challenge.e164, canFill ? setCode : null);

  return (
    <View testID="sms-tab" style={{ gap: 16 }}>
      {s.step === "phone" ? (
        <PhoneStep challenge={challenge} />
      ) : (
        <CodeStep challenge={challenge} />
      )}
    </View>
  );
}

function PhoneStep({ challenge }: { challenge: CodeChallenge }) {
  const t = useTranslations("signin.sms");
  const now = useNow();
  const { state: s } = challenge;
  const waiting = s.phoneError === "rate_limited" && secondsUntil(s.rateLimitedUntil, now) > 0;
  const ready = challenge.phoneValid && !s.sending && !waiting;

  useFooterAction({
    testID: "sms-send",
    label: s.sending ? t("sending") : t("submit"),
    ready,
    busy: s.sending,
    onPress: () => void challenge.send(),
  });

  return (
    <View style={{ gap: 8 }}>
      <FieldLabel>{t("label")}</FieldLabel>
      <PhoneRow
        testID="sms-phone"
        label={t("label")}
        digits={s.digits}
        onChange={challenge.setPhone}
        placeholder={t("placeholder")}
        flag
        focus={s.phoneFocus}
        invalid={Boolean(s.phoneError)}
        onSubmit={() => {
          if (ready) void challenge.send();
        }}
      />
      <ErrorLine code={s.phoneError} retryAt={s.rateLimitedUntil} />
    </View>
  );
}

function CodeStep({ challenge }: { challenge: CodeChallenge }) {
  const t = useTranslations("signin.sms");
  const now = useNow();
  const { state: s } = challenge;
  const noAccount = s.codeError === "no_account";
  const expired = s.expiresAt !== null && secondsUntil(s.expiresAt, now) === 0;
  const waiting = s.codeError === "rate_limited" && secondsUntil(s.rateLimitedUntil, now) > 0;
  const readOnly =
    s.codeState === "checking" || s.codeState === "ok" || s.codeState === "locked" || noAccount;

  // The code is sent by itself: no button in the footer.
  useFooterAction(null);

  return (
    <View style={{ gap: 14 }}>
      <Text size={14} tone="muted" lineHeight={24}>
        {t.rich("sentTo", {
          phone: formatFullPhone(s.digits),
          num: (chunks) => (
            <Text face="mono" weight={600} size={14} style={{ writingDirection: "ltr" }}>
              {chunks}
            </Text>
          ),
          change: (chunks) => (
            <InlineLink onPress={challenge.changeNumber} label={t("changeLabel")}>
              {chunks}
            </InlineLink>
          ),
        })}
      </Text>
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
            hint={t("hint")}
            checkingLabel={t("checking")}
            hasError={Boolean(s.codeError)}
            onResend={() => void challenge.resend()}
            sending={s.sending}
            waiting={waiting}
          />
          <ErrorLine code={s.codeError} retryAt={s.rateLimitedUntil} />
        </>
      )}
    </View>
  );
}
