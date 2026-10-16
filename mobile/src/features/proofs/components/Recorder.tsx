/**
 * The in-app recorder on the phone (the website's `Recorder.tsx`; no drawing): what to film, the
 * phone's camera opened once the server opened a session with its own time, the upload, then what
 * the server kept (its start and end time, the file's fingerprint). The video stays private.
 * `unboxing`: a buyer's parcel; `packing`: a store's parcel before it leaves. In a sheet, it can't
 * be closed while a recording runs or goes up.
 */
import { useEffect, useRef } from "react";
import { ActivityIndicator, View } from "react-native";

import { Button, Icon, Sheet, Text } from "@/components/ui";
import { useFormatter, useTranslations } from "@/lib/i18n";
import { useTheme } from "@/theme";

import type { RecordingDone } from "../api";
import { useProofsReference } from "../web/hooks/useProofsReference";
import { useRecorder, type RecorderTarget } from "../hooks/useRecorder";
import { recorderWordOf } from "../logic";
import { clockLabel, shortHash } from "../web/rules";
import { VideoIcon } from "./parts";

export function RecorderPanel({
  target,
  onDone,
  onClose,
  onBusy,
}: {
  target: RecorderTarget;
  onDone?: (done: RecordingDone) => void;
  onClose?: () => void;
  /** Told when a recording starts or ends (a sheet must not close while it runs). */
  onBusy?: (busy: boolean) => void;
}) {
  const t = useTranslations("proofs.recorder");
  const tApp = useTranslations("app.proofs.recorder");
  const format = useFormatter();
  const theme = useTheme();
  const ref = useProofsReference();
  const rec = useRecorder(target, onDone);
  const packing = target.purpose === "packing";
  const max = rec.session?.max_seconds ?? ref?.video_max_seconds ?? null;

  useEffect(() => {
    onBusy?.(rec.busy);
  }, [rec.busy, onBusy]);

  const time = (iso: string) =>
    format.dateTime(new Date(iso), { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const word = rec.reason ? recorderWordOf(rec.reason) : null;
  const reason = word
    ? word.from === "app"
      ? tApp(`errors.${word.key}` as "errors.cancelled")
      : t(`errors.${word.key}` as "errors.generic")
    : null;
  const file = rec.done?.file;
  const phase = rec.phase;

  return (
    <View style={{ gap: 12 }} testID="recorder">
      <Text size={13.5} tone="textSoft" lineHeight={20}>
        {t(packing ? "leadPacking" : "leadUnboxing")}
      </Text>

      <View
        style={{
          height: 150,
          alignItems: "center",
          justifyContent: "center",
          gap: 8,
          borderRadius: theme.radii.md,
          borderWidth: 1,
          borderColor: phase === "done" ? theme.colors.okLine : theme.colors.line,
          backgroundColor: theme.colors.panel2,
        }}
      >
        {phase === "camera" || phase === "opening" || phase === "sending" ? (
          <ActivityIndicator color={theme.colors.muted} />
        ) : phase === "done" ? (
          <Icon name="check" size={34} tone="green" strokeWidth={2.4} />
        ) : (
          <VideoIcon size={34} tone="faint" />
        )}
        {phase === "camera" ? (
          <Text size={13} tone="muted">
            {t("asking")}
          </Text>
        ) : phase === "recording" ? (
          <Text size={13} tone="muted" testID="recorder-clock">
            {tApp("filming")}
          </Text>
        ) : phase === "sending" ? (
          <Text size={13} tone="muted">
            {t("sending")}
          </Text>
        ) : null}
      </View>

      {phase === "sending" ? (
        <View
          accessibilityRole="progressbar"
          accessibilityLabel={t("sending")}
          accessibilityValue={{ min: 0, max: 100, now: Math.round(rec.progress * 100) }}
          style={{
            height: 6,
            overflow: "hidden",
            borderRadius: theme.radii.bar,
            backgroundColor: theme.colors.panel2,
          }}
        >
          <View
            style={{
              width: `${Math.round(rec.progress * 100)}%`,
              height: "100%",
              backgroundColor: theme.colors.text,
            }}
          />
        </View>
      ) : null}

      {phase === "done" && file?.recording ? (
        <View
          accessibilityRole="alert"
          testID="recorder-done"
          style={{
            gap: 4,
            paddingHorizontal: 14,
            paddingVertical: 12,
            borderRadius: theme.radii.md,
            borderWidth: 1,
            borderColor: theme.colors.okLine,
          }}
        >
          <Text weight={700} size={14.5}>
            {t("done.title")}
          </Text>
          <Text size={13} tone="textSoft" lineHeight={19}>
            {t("done.text", {
              start: time(file.recording.started_at),
              end: file.recording.stopped_at ? time(file.recording.stopped_at) : "—",
              hash: shortHash(file.recording.sha256),
            })}
          </Text>
          <Text size={12} tone="faint" lineHeight={17}>
            {t("done.private")}
          </Text>
        </View>
      ) : null}

      {reason ? (
        <Text
          size={13.5}
          tone="redText"
          accessibilityRole="alert"
          testID="recorder-error"
          lineHeight={20}
        >
          {reason}
        </Text>
      ) : null}

      {phase !== "done" ? (
        <View style={{ gap: 6 }}>
          {max !== null ? (
            <Text size={12.5} tone="muted" lineHeight={18}>
              {tApp("phoneHow", { time: clockLabel(max) })}
            </Text>
          ) : null}
          <Text size={12} tone="faint" lineHeight={18}>
            {t("how")} {t("private")}
          </Text>
        </View>
      ) : null}

      <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "flex-end", gap: 8 }}>
        {phase === "idle" || phase === "error" ? (
          <Button
            label={phase === "error" ? t("retry") : t("start")}
            variant={phase === "error" ? "outline" : "primary"}
            onPress={() => void rec.film()}
            testID="recorder-start"
          />
        ) : null}
        {phase === "done" ? (
          <>
            <Button label={t("again")} variant="outline" onPress={() => void rec.film()} />
            {onClose ? (
              <Button
                label={t("close")}
                variant="secondary"
                onPress={onClose}
                testID="recorder-close"
              />
            ) : null}
          </>
        ) : null}
      </View>
    </View>
  );
}

/** The recorder in a sheet: it can't be closed while a recording runs or goes up. */
export function RecorderSheet({
  open,
  onClose,
  target,
  onDone,
  title,
}: {
  open: boolean;
  onClose: () => void;
  target: RecorderTarget;
  onDone?: (done: RecordingDone) => void;
  /** Another title than "Filmer le déballage / l'emballage" (the pack mode's "Emballage · ref"). */
  title?: string;
}) {
  const t = useTranslations("proofs.recorder");
  const busy = useRef(false);
  const packing = target.purpose === "packing";
  return (
    <Sheet
      open={open}
      onClose={() => {
        if (!busy.current) onClose();
      }}
      title={title ?? t(packing ? "titlePacking" : "titleUnboxing")}
      testID="recorder-window"
    >
      <Text size={12.5} tone="muted">
        {t("subtitle")}
      </Text>
      {open ? (
        <RecorderPanel
          target={target}
          onDone={onDone}
          onClose={onClose}
          onBusy={(b) => {
            busy.current = b;
          }}
        />
      ) : null}
    </Sheet>
  );
}
