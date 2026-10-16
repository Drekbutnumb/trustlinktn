"use client";

import { Circle, Square } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { useEffect, useId, useRef } from "react";

import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Icon,
  Spinner,
} from "@/components/ui";
import { cn } from "@/lib/utils";

import type { RecordingDone } from "../api";
import { RECORDER_ERRORS, RECORDER_WARN_SECONDS, type RecorderError } from "../data";
import { useRecorder, type RecorderTarget } from "../hooks/useRecorder";
import { busyRecording, clockLabel, shortHash } from "../rules";

/**
 * The in-app recorder (no drawing; built in the look of the other windows): the camera, a session
 * the server opens with its own time, the clock until the longest recording, the upload, then
 * what the server kept (its start and end time, the file's fingerprint). The video stays private.
 * `purpose` unboxing: a buyer's parcel; packing: a store's parcel before it leaves.
 */
export function RecorderPanel({
  target,
  onDone,
  onClose,
  onBusy,
}: {
  target: RecorderTarget;
  onDone?: (done: RecordingDone) => void;
  onClose?: () => void;
  /** Told when a recording starts or ends (a window must not close while it runs). */
  onBusy?: (busy: boolean) => void;
}) {
  const t = useTranslations("proofs.recorder");
  const format = useFormatter();
  const rec = useRecorder(target, onDone);
  const video = useRef<HTMLVideoElement>(null);
  const packing = target.purpose === "packing";

  useEffect(() => {
    if (video.current) video.current.srcObject = rec.stream;
  }, [rec.stream]);
  const busy = busyRecording(rec.phase);
  useEffect(() => {
    onBusy?.(busy);
  }, [busy, onBusy]);

  const time = (iso: string) =>
    format.dateTime(new Date(iso), { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const max = rec.session?.max_seconds ?? null;
  const reason = rec.reason
    ? (RECORDER_ERRORS as readonly string[]).includes(rec.reason)
      ? t(`errors.${rec.reason as RecorderError}`)
      : t("errors.generic")
    : null;
  const live = rec.phase === "recording";
  const file = rec.done?.file;

  return (
    <div className="flex flex-col gap-3" data-testid="recorder" data-phase={rec.phase}>
      <p className="m-0 text-[13.5px] leading-normal text-text-soft">
        {t(packing ? "leadPacking" : "leadUnboxing")}
      </p>

      <div className="relative aspect-video overflow-hidden rounded-lg border border-line bg-panel2">
        <video
          ref={video}
          autoPlay
          muted
          playsInline
          aria-label={t("preview")}
          className={cn("size-full object-cover", !rec.stream && "hidden")}
        />
        {!rec.stream ? (
          <span className="absolute inset-0 grid place-items-center text-faint">
            {rec.phase === "camera" || rec.phase === "sending" ? (
              <Spinner />
            ) : rec.phase === "done" ? (
              <Icon name="check" size={34} strokeWidth={2.4} className="text-green" />
            ) : (
              <Icon name="eye" size={34} strokeWidth={1.4} />
            )}
          </span>
        ) : null}
        {live ? (
          <span
            className="absolute start-2.5 top-2.5 flex h-7 items-center gap-1.5 rounded-sm bg-black/75 px-2 font-mono text-[12.5px] font-semibold text-on-photo"
            role="timer"
            aria-live="off"
            data-testid="recorder-clock"
          >
            <span aria-hidden className="size-2 rounded-full bg-red motion-safe:animate-pulse" />
            {t("rec")} {clockLabel(rec.elapsed)}
          </span>
        ) : null}
        {live && max !== null ? (
          <span
            className={cn(
              "absolute end-2.5 top-2.5 flex h-7 items-center rounded-sm bg-black/75 px-2 font-mono text-[12.5px] font-semibold",
              rec.left <= RECORDER_WARN_SECONDS ? "text-red-text" : "text-on-photo",
            )}
          >
            {t("left", { time: clockLabel(rec.left) })}
          </span>
        ) : null}
      </div>

      {rec.phase === "sending" ? (
        <span
          role="progressbar"
          aria-valuenow={Math.round(rec.progress * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={t("sending")}
          className="block h-1.5 overflow-hidden rounded-bar bg-panel2"
        >
          <span
            className="block h-full bg-text motion-safe:transition-[width]"
            style={{ width: `${Math.round(rec.progress * 100)}%` }}
          />
        </span>
      ) : null}

      {rec.phase === "done" && file?.recording ? (
        <div
          role="status"
          className="rounded-md border border-ok-line px-3.5 py-3"
          data-testid="recorder-done"
        >
          <strong className="text-[14.5px]">{t("done.title")}</strong>
          <p className="m-0 mt-1 text-[13px] leading-normal text-text-soft">
            {t("done.text", {
              start: time(file.recording.started_at),
              end: file.recording.stopped_at ? time(file.recording.stopped_at) : "—",
              hash: shortHash(file.recording.sha256),
            })}
          </p>
          <p className="m-0 mt-1 text-[12px] text-faint">{t("done.private")}</p>
        </div>
      ) : null}

      {reason ? (
        <p role="alert" className="m-0 text-[13.5px] text-red-text" data-testid="recorder-error">
          {reason}
        </p>
      ) : null}

      {rec.phase !== "done" ? (
        <p className="m-0 text-[12px] leading-[1.5] text-faint">
          {t("how")} {t("private")}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-end gap-2">
        {rec.phase === "idle" || rec.phase === "error" ? (
          <Button
            variant={rec.phase === "error" ? "outline" : "primary"}
            onClick={() => void rec.ask()}
            data-testid="recorder-camera"
          >
            {rec.phase === "error" ? t("retry") : t("camera")}
          </Button>
        ) : null}
        {rec.phase === "camera" ? (
          <span className="text-[13px] text-muted">{t("asking")}</span>
        ) : null}
        {rec.phase === "ready" || rec.phase === "opening" ? (
          <Button
            onClick={() => void rec.start()}
            loading={rec.phase === "opening"}
            data-testid="recorder-start"
          >
            <Circle size={14} fill="currentColor" aria-hidden="true" />
            {t("start")}
          </Button>
        ) : null}
        {live ? (
          <Button onClick={rec.stop} data-testid="recorder-stop">
            <Square size={13} fill="currentColor" aria-hidden="true" />
            {t("stop")}
          </Button>
        ) : null}
        {rec.phase === "done" ? (
          <>
            <Button variant="outline" onClick={() => void rec.ask()}>
              {t("again")}
            </Button>
            {onClose ? (
              <Button variant="secondary" onClick={onClose} data-testid="recorder-close">
                {t("close")}
              </Button>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}

/** The recorder in a window: it can't be closed while a recording runs or goes up. */
export function RecorderDialog({
  open,
  onOpenChange,
  target,
  onDone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  target: RecorderTarget;
  onDone?: (done: RecordingDone) => void;
}) {
  const t = useTranslations("proofs.recorder");
  const titleId = useId();
  const busy = useRef(false);
  const packing = target.purpose === "packing";
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next && busy.current) return;
        onOpenChange(next);
      }}
    >
      <DialogContent size="md" closeLabel={t("close")} data-testid="recorder-window">
        <DialogHeader>
          <DialogTitle id={titleId}>{t(packing ? "titlePacking" : "titleUnboxing")}</DialogTitle>
          <DialogDescription>{t("subtitle")}</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {open ? (
            <RecorderPanel
              target={target}
              onDone={onDone}
              onClose={() => onOpenChange(false)}
              onBusy={(b) => {
                busy.current = b;
              }}
            />
          ) : null}
        </DialogBody>
      </DialogContent>
    </Dialog>
  );
}
