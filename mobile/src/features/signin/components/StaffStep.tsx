import { useState } from "react";
import { View } from "react-native";

import { Icon, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";

import { getMe, toApiError, verifyStaffCode } from "../api";
import { useSecondsLeft } from "../web/hooks/useSecondsLeft";
import { staffCodeState, type StaffChallenge } from "../web/components/card/staff";
import { CODE_LENGTH } from "../web/components/sms/phone";
import { formatClock } from "../web/components/sms/time";
import { CodeBoxes, ErrorLine } from "./parts";

export interface StaffStepProps {
  challenge: StaffChallenge;
  onSignedIn: () => void;
  onBusy: (busy: boolean) => void;
}

export function StaffStep({ challenge, onSignedIn, onBusy }: StaffStepProps) {
  const t = useTranslations("signin");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const secondsLeft = useSecondsLeft(challenge.wait);

  async function submit(value: string) {
    setBusy(true);
    onBusy(true);
    setError(null);
    try {
      await verifyStaffCode(challenge.token, value);
    } catch (failure) {
      setBusy(false);
      onBusy(false);
      setError(toApiError(failure).code);
      setCode("");
      return;
    }
    try {
      await getMe();
    } catch {}
    onSignedIn();
  }

  function onChange(raw: string) {
    const digits = raw.replace(/\D/g, "").slice(0, CODE_LENGTH);
    setCode(digits);
    if (error) setError(null);
    if (digits.length === CODE_LENGTH && !busy) void submit(digits);
  }

  const state = staffCodeState(error, busy);
  return (
    <View style={{ gap: 14 }} testID="staff-step">
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Icon name="shield" size={13} />
          <Text face="mono" size={11.5} weight={700} tone="muted">
            {t("staff.eyebrow")}
          </Text>
        </View>
        <Text face="display" size={20} weight={700}>
          {t("staff.title")}
        </Text>
        <Text size={13.5} tone="muted" lineHeight={20}>
          {t("staff.text")}
        </Text>
      </View>
      <CodeBoxes
        label={t("staff.codeLabel")}
        code={code}
        codeState={state}
        onChange={onChange}
        readOnly={busy || state === "locked"}
      />
      <Text size={12.5} tone="muted">
        {busy
          ? t("staff.checking")
          : secondsLeft > 0
            ? t("staff.expires", { time: formatClock(secondsLeft) })
            : ""}
      </Text>
      <ErrorLine code={error} />
      <Text size={12} tone="faint">
        {t("staff.session")}
      </Text>
    </View>
  );
}
