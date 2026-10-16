/**
 * "Faire appel" next to "Contacter un modérateur" on a refusal by a moderator (website:
 * RefusalAppeal; `POST /appeals` with `target_type: "ownership_rejection"`): a short text (20
 * characters at least) that another moderator reads; afterwards, the appeal's state and the
 * answer. Nothing shows for a refusal that cannot be appealed (a page verified by someone else,
 * the window passed). The same appeal is listed in Paramètres › Restrictions et recours.
 *
 * Phone touch: in the hero, the form opens in a sheet; inside the verification sheet (a sheet
 * already), it unfolds in place.
 */
import { useState } from "react";
import { View } from "react-native";

import { Button, Input, Presence, Sheet, Text } from "@/components/ui";
import { ApiError } from "@/lib/api";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import { APPEAL_MIN_CHARS, useRefusalAppeal, type RefusalAppealState } from "../web/appeal";

const APPEAL_STATES = ["open", "upheld", "overturned"] as const;
const APPEAL_MAX_CHARS = 3000;

export function RefusalAppeal({
  challengeId,
  place,
}: {
  challengeId: string | null;
  /** `hero`: under the hero's text; `window`: under the verification sheet's refusal box. */
  place: "hero" | "window";
}) {
  const t = useTranslations("setup.appeal");
  const format = useFormatter();
  const state = useRefusalAppeal(challengeId);
  const [open, setOpen] = useState(false);
  if (!challengeId || !state.ready) return null;

  if (state.appeal) {
    const status = (APPEAL_STATES as readonly string[]).includes(state.appeal.status)
      ? (state.appeal.status as (typeof APPEAL_STATES)[number])
      : "open";
    return (
      <View testID="refusal-appeal-state" accessibilityLiveRegion="polite" style={{ gap: 2 }}>
        <Text size={13.5} weight={700} tone={status === "overturned" ? "green" : "text"}>
          {t(`state.${status}`, {
            date: format.dateTime(new Date(state.appeal.created_at), {
              day: "numeric",
              month: "long",
            }),
          })}
        </Text>
        {state.appeal.decision_reason ? (
          <Text size={13} tone="muted" lineHeight={18}>
            {t("answer", { reason: state.appeal.decision_reason })}
          </Text>
        ) : null}
      </View>
    );
  }
  if (!state.appealable) return null;

  if (place === "window") {
    return open ? (
      <AppealForm state={state} onDone={() => setOpen(false)} onCancel={() => setOpen(false)} />
    ) : (
      <Button
        variant="outline"
        icon="scale"
        label={t("go")}
        onPress={() => setOpen(true)}
        testID="refusal-appeal-open"
        style={{ alignSelf: "flex-start" }}
      />
    );
  }
  return (
    <>
      <Button
        variant="outline"
        icon="scale"
        label={t("go")}
        onPress={() => setOpen(true)}
        testID="refusal-appeal-open"
        style={{ alignSelf: "flex-start" }}
      />
      <Presence open={open}>
        <AppealSheet state={state} onClose={() => setOpen(false)} />
      </Presence>
    </>
  );
}

/** The text, its count, and who reads it; `send` files it (errors in the website's words). */
function useAppealDraft(state: RefusalAppealState, onDone: () => void) {
  const t = useTranslations("setup.appeal");
  const errors = useTranslations("errors.codes");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const n = text.trim().length;
  const ok = n >= APPEAL_MIN_CHARS;
  const send = async () => {
    if (!ok || busy) return;
    setBusy(true);
    setError(null);
    try {
      await state.file(text.trim());
      onDone();
    } catch (er) {
      setError(
        er instanceof ApiError && errors.has(er.code as never)
          ? errors(er.code as never)
          : t("failed"),
      );
    } finally {
      setBusy(false);
    }
  };
  return { text, setText, busy, error, n, ok, send };
}

function Fields({ draft }: { draft: ReturnType<typeof useAppealDraft> }) {
  const t = useTranslations("setup.appeal");
  return (
    <>
      <Input
        label={t("label")}
        value={draft.text}
        onChangeText={draft.setText}
        placeholder={t("ph")}
        multiline
        autoFocus
        maxLength={APPEAL_MAX_CHARS}
        error={draft.error}
        testID="refusal-appeal-text"
        style={{ minHeight: 110 }}
      />
      <Text face="mono" size={11.5} tone={draft.ok ? "green" : "muted"}>
        {draft.ok ? t("enough") : t("count", { n: draft.n, min: APPEAL_MIN_CHARS })}
      </Text>
      <Text size={12.5} tone="muted" lineHeight={18}>
        {t("who")}
      </Text>
    </>
  );
}

/** In the hero: the form in its own sheet, "Envoyer le recours" at its foot. */
function AppealSheet({ state, onClose }: { state: RefusalAppealState; onClose: () => void }) {
  const t = useTranslations("setup.appeal");
  const draft = useAppealDraft(state, onClose);
  return (
    <Sheet
      open
      onClose={onClose}
      title={t("go")}
      testID="refusal-appeal-form"
      footer={
        <Button
          block
          size="lg"
          icon="scale"
          label={t("send")}
          loading={draft.busy}
          disabled={!draft.ok}
          onPress={() => void draft.send()}
          testID="refusal-appeal-send"
        />
      }
    >
      <Fields draft={draft} />
    </Sheet>
  );
}

/** Inside the verification sheet: the form unfolds in place. */
function AppealForm({
  state,
  onDone,
  onCancel,
}: {
  state: RefusalAppealState;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("setup.appeal");
  const theme = useTheme();
  const draft = useAppealDraft(state, onDone);
  return (
    <View
      testID="refusal-appeal-form"
      style={{
        gap: 10,
        padding: 12,
        borderRadius: theme.radii.strip,
        borderWidth: 1,
        borderColor: theme.colors.lineHi,
        backgroundColor: theme.colors.input,
      }}
    >
      <Fields draft={draft} />
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Button variant="outline" label={t("cancel")} haptic={false} onPress={onCancel} />
        <Button
          icon="scale"
          label={t("send")}
          loading={draft.busy}
          disabled={!draft.ok}
          onPress={() => void draft.send()}
          style={{ flex: 1 }}
          testID="refusal-appeal-send"
        />
      </View>
    </View>
  );
}
