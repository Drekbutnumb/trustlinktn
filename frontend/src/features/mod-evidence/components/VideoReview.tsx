"use client";

import { Check, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Chip, EmptyState, Icon, Spinner, toast } from "@/components/ui";
import { refreshModCounts } from "@/features/shell";
import { useFormatter } from "@/i18n";
import { cn } from "@/lib/utils";

import {
  decideFace,
  type FaceDecision,
  type Keyframe,
  type KeyframeFace,
  type Review,
} from "../api";
import { BOX_COLOR, toFrac } from "../data";
import { useErrorText } from "../hooks";
import { Eyebrow, StatusChip } from "./bits";

const FACE = BOX_COLOR.face;
/** A face's decision as a dot: to decide (amber), masked (green: done), left visible (faint). */
const STATUS_DOT = { suggested: "todo", confirmed: "done", rejected: "idle" } as const;

/**
 * A video: the original to watch (staff access, logged), what was read from it (duration, size,
 * frames), and its still frames with the faces the detector suggests. A face decision records the
 * moderator's look: nothing is applied to the video; the video is published as it is.
 */
export function VideoReview({
  review,
  update,
  onChanged,
}: {
  review: Review;
  update: (change: (r: Review) => Review) => void;
  onChanged: () => void;
}) {
  const t = useTranslations("modEvidence.video");
  const format = useFormatter();
  const v = review.evidence.video;
  const frames = review.keyframes ?? [];
  const facts = v
    ? [
        v.duration_label ? t("facts.duration", { d: v.duration_label }) : null,
        v.width && v.height ? `${v.width}×${v.height}` : null,
        v.fps ? t("facts.fps", { n: format.number(v.fps, { maximumFractionDigits: 1 }) }) : null,
        v.frame_count ? t("facts.frames", { n: v.frame_count }) : null,
      ].filter(Boolean)
    : [];
  return (
    <div className="flex flex-col gap-4" data-testid="video-review">
      <video
        src={review.preview_url}
        controls
        preload="metadata"
        className="max-h-[60vh] w-full rounded-xl border border-line bg-mask"
        aria-label={t("player")}
      />
      <div className="flex flex-wrap items-center gap-1.5">
        {facts.map((f) => (
          <Chip key={f} variant="strong">
            <span dir="ltr">{f}</span>
          </Chip>
        ))}
        {v?.unreadable ? <StatusChip tone="todo">{t("unreadable")}</StatusChip> : null}
        {!v ? <Chip variant="neutral">{t("notRead")}</Chip> : null}
      </div>
      <p className="m-0 text-[12.5px] leading-normal text-muted">{t("note")}</p>
      <Eyebrow>{t("frames", { n: frames.length })}</Eyebrow>
      {frames.length === 0 ? (
        <EmptyState size="sm" icon={<Icon name="picture" />} title={t("noFrames")} />
      ) : (
        <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3 p-0">
          {frames.map((k) => (
            <Frame
              key={k.index}
              frame={k}
              evidenceId={review.evidence.id}
              onSaved={(face) => {
                update((r) => ({
                  ...r,
                  keyframes: (r.keyframes ?? []).map((f) =>
                    f.index === k.index
                      ? { ...f, faces: f.faces.map((x) => (x.id === face.id ? face : x)) }
                      : f,
                  ),
                }));
                refreshModCounts();
                onChanged();
              }}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function Frame({
  frame,
  evidenceId,
  onSaved,
}: {
  frame: Keyframe;
  evidenceId: string;
  onSaved: (face: KeyframeFace) => void;
}) {
  const t = useTranslations("modEvidence.video");
  const errorText = useErrorText();
  const [busy, setBusy] = useState<string | null>(null);
  const decide = async (face: KeyframeFace, status: FaceDecision) => {
    setBusy(face.id);
    try {
      const saved = await decideFace(evidenceId, frame.index, face.id, status);
      onSaved(saved);
      toast.success(t(status === "confirmed" ? "faceConfirmed" : "faceRejected"), {
        description: t("at", { time: frame.time_label ?? `#${frame.frame}` }),
      });
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <li
      className="flex flex-col gap-2 rounded-lg border border-line bg-panel p-2"
      data-testid="video-frame"
    >
      <div
        className="relative overflow-hidden rounded-md bg-mask"
        dir="ltr"
        style={{ aspectRatio: `${frame.width} / ${frame.height}` }}
      >
        {/* A short-lived link to a still of the original (staff only). */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={frame.url}
          alt={t("frameAlt", { time: frame.time_label ?? frame.frame })}
          className="absolute inset-0 size-full"
        />
        {frame.faces.map((f) => {
          const r = toFrac(f, frame.width, frame.height);
          return (
            <span
              key={f.id}
              aria-hidden
              className={cn(
                "absolute rounded-bar border-2",
                f.status === "suggested" && "border-dashed",
                f.status === "rejected" && "border-dotted opacity-50",
              )}
              style={{
                left: `${r.x * 100}%`,
                top: `${r.y * 100}%`,
                width: `${r.w * 100}%`,
                height: `${r.h * 100}%`,
                borderColor: FACE,
              }}
            />
          );
        })}
        <span className="absolute start-1.5 top-1.5 rounded-xs bg-pop px-1.5 py-px font-mono text-[10.5px] font-bold text-text">
          {frame.time_label ?? `#${frame.frame}`}
        </span>
      </div>
      {frame.faces.length === 0 ? (
        <p className="m-0 text-[12px] text-faint">{t("noFaces")}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {frame.faces.map((f, i) => (
            <li
              key={f.id}
              className="flex items-center gap-1.5 text-[12px]"
              data-testid="video-face"
            >
              <span aria-hidden className="size-2 rounded-full" style={{ background: FACE }} />
              <span className="min-w-0 flex-1 truncate">
                {t("face", { n: i + 1 })}
                {f.confidence != null ? (
                  <span className="font-mono text-faint"> · {Math.round(f.confidence * 100)}%</span>
                ) : null}
              </span>
              <StatusChip tone={STATUS_DOT[f.status]}>{t(`status.${f.status}`)}</StatusChip>
              {busy === f.id ? (
                <Spinner className="size-4" />
              ) : (
                <>
                  <FaceButton
                    label={t("isFace")}
                    on={f.status === "confirmed"}
                    onClick={() => void decide(f, "confirmed")}
                  >
                    <Check size={12} aria-hidden />
                  </FaceButton>
                  <FaceButton
                    label={t("notFace")}
                    on={f.status === "rejected"}
                    onClick={() => void decide(f, "rejected")}
                  >
                    <X size={12} aria-hidden />
                  </FaceButton>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

function FaceButton({
  label,
  on,
  onClick,
  children,
}: {
  label: string;
  on: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={on}
      aria-label={label}
      title={label}
      className={cn(
        "inline-grid size-6 place-items-center rounded-sm border",
        on
          ? "border-line-hi bg-panel2 text-text"
          : "border-line bg-transparent text-muted hover:text-text",
      )}
    >
      {children}
    </button>
  );
}
