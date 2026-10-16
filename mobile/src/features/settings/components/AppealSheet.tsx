/**
 * "Faire appel" (website: AppealForm; `POST /appeals`): why the decision does not match the facts,
 * in her words (20 characters at least). Once per decision; another moderator than the one who
 * decided reads it. Phone touch: a sheet, the send button at its foot, the count as she types.
 */
import { useState } from "react";

import { Button, Input, Presence, Sheet, Text } from "@/components/ui";
import { useTranslations } from "@/lib/i18n";

import { appealReady } from "../logic";
import { fileAppeal } from "../web/api";
import { APPEAL_MAX_CHARS, APPEAL_MIN_CHARS } from "../web/data";
import { useErrorText } from "./parts";

export function AppealSheet({
  target,
  id,
  title,
  onClose,
  onDone,
}: {
  target: "sanction" | "ownership_rejection";
  /** The decision appealed (a restriction, a refused verification); null: the sheet is closed. */
  id: string | null;
  /** What is appealed ("Dépôt de réclamations suspendu", "Instagram"). */
  title: string;
  onClose: () => void;
  onDone: () => void;
}) {
  // kept while it closes (the motion language: the window goes down before it goes)
  return (
    <Presence open={!!id}>
      {id ? (
        <AppealWindow
          key={id}
          target={target}
          id={id}
          title={title}
          onClose={onClose}
          onDone={onDone}
        />
      ) : null}
    </Presence>
  );
}

function AppealWindow({
  target,
  id,
  title,
  onClose,
  onDone,
}: {
  target: "sanction" | "ownership_rejection";
  id: string;
  title: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const t = useTranslations("settings.appeal");
  const tr = useTranslations("settings.restrictions");
  const errorText = useErrorText(t("failed"));
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = text.trim().length;
  const ok = appealReady(text, APPEAL_MIN_CHARS);
  const send = async () => {
    if (!ok || busy) return;
    setBusy(true);
    setError(null);
    try {
      await fileAppeal(target, id, text.trim());
      onDone();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={`${tr("appeal")} · ${title}`}
      testID="appeal-form"
      footer={
        <Button
          block
          size="lg"
          icon="scale"
          label={t("send")}
          loading={busy}
          disabled={!ok}
          onPress={() => void send()}
          testID="appeal-send"
        />
      }
    >
      <Input
        label={t("label")}
        value={text}
        onChangeText={setText}
        placeholder={t("ph")}
        multiline
        autoFocus
        maxLength={APPEAL_MAX_CHARS}
        error={error}
        testID="appeal-text"
        style={{ minHeight: 120 }}
      />
      <Text face="mono" size={11.5} tone={ok ? "green" : "muted"} accessibilityLiveRegion="polite">
        {ok ? t("enough") : t("count", { n, min: APPEAL_MIN_CHARS })}
      </Text>
      <Text size={12.5} tone="muted">
        {t("who")}
      </Text>
    </Sheet>
  );
}
