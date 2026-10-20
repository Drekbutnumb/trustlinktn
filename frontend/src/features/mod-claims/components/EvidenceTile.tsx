"use client";

import { useTranslations } from "next-intl";

import { Icon, Mono, Spinner } from "@/components/ui";
import { Link } from "@/i18n";
import { moderationHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { getEvidenceUrl, type CaseEvidence } from "../api";
import { isKnown, sizeParts } from "../data";
import { Code, StatusChip, useLabels, When } from "./bits";
import { useOriginalsLocked, useThumb } from "./thumbs";

export function EvidenceTile({ ev, number }: { ev: CaseEvidence; number: number }) {
  const t = useTranslations("modClaims.evidence");
  const labels = useLabels();
  const locked = useOriginalsLocked();
  const image = ev.mime.startsWith("image/") && ev.viewable;
  const thumb = useThumb(image ? ev.id : null);
  const size = sizeParts(ev.size_bytes);
  const openOriginal = () => {
    const w = window.open("", "_blank");
    void getEvidenceUrl(ev.id, "original").then(
      (url) => {
        if (w) {
          w.opener = null;
          w.location.href = url;
        }
      },
      () => w?.close(),
    );
  };
  return (
    <figure
      id={`ev-${ev.id}`}
      className="m-0 flex w-[168px] scroll-mt-24 flex-col overflow-hidden rounded-tile border border-line bg-panel2 target:shadow-[0_0_0_2px_var(--text)] max-sm:w-[calc(50%-0.25rem)]"
      data-testid="mod-claim-evidence"
    >
      <Link
        href={moderationHref("evidence", ev.id)}
        className="relative block aspect-[4/3] overflow-hidden border-b border-line2 bg-input no-underline"
        aria-label={t("openAria", { n: number })}
      >
        {image && thumb.data ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb.data} alt="" className="size-full object-cover" loading="lazy" />
        ) : (
          <span className="grid size-full place-items-center text-muted">
            {image && thumb.loading ? (
              <Spinner />
            ) : (
              <span className="flex flex-col items-center gap-1 text-[11px]">
                <Icon
                  name={
                    ev.mime.startsWith("video/")
                      ? "picture"
                      : ev.mime === "application/pdf"
                        ? "clipboard"
                        : "image"
                  }
                  size={20}
                />
                {ev.video?.duration_label ? <Mono>{ev.video.duration_label}</Mono> : null}
                {!ev.viewable ? t("notViewable") : locked ? t("locked") : null}
              </span>
            )}
          </span>
        )}
        <span className="absolute start-1.5 top-1.5 rounded-xs bg-pop px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-text">
          P{number}
        </span>
        {ev.reused_elsewhere ? (
          <span className="absolute end-1.5 top-1.5 inline-flex items-center gap-1 rounded-xs bg-pop px-1.5 py-0.5 text-[10.5px] font-bold text-text">
            <Icon name="copy" size={10} className="text-warn-text" />
            {t("reused")}
          </span>
        ) : null}
      </Link>
      <figcaption className="flex flex-col gap-1 p-2 text-[11.5px]">
        <strong className="truncate text-[12px]" title={ev.kind}>
          {labels.kind(ev.kind)}
        </strong>
        <span className="flex flex-wrap items-center gap-x-1.5 text-muted">
          <Mono>{t(`size.${size.unit}`, { n: size.n })}</Mono>
          <span>·</span>
          <Mono>{t("strength", { n: ev.strength_level })}</Mono>
          {ev.video && !ev.video.unreadable && ev.video.width && ev.video.height ? (
            <>
              <span>·</span>
              <Mono>
                {ev.video.width}x{ev.video.height}
              </Mono>
            </>
          ) : null}
        </span>
        <span className="flex flex-wrap gap-1">
          {ev.processing_status !== "done" ? (
            <StatusChip tone={ev.processing_status === "failed" ? "todo" : "idle"}>
              {isKnown("processing", ev.processing_status) ? (
                <Code list="processing" code={ev.processing_status} />
              ) : (
                ev.processing_status
              )}
            </StatusChip>
          ) : null}
          {ev.shared_with_other_party ? <StatusChip icon="eye">{t("shared")}</StatusChip> : null}
          {ev.status === "rejected" ? <StatusChip tone="todo">{t("rejected")}</StatusChip> : null}
        </span>
        <When at={ev.uploaded_at} className="text-faint" />
        <span className="mt-0.5 flex items-center gap-1">
          <Link
            href={moderationHref("evidence", ev.id)}
            className={cn(
              "inline-flex h-6 flex-1 items-center justify-center gap-1 rounded-xs border border-line text-[11px] font-bold text-text no-underline hover:bg-panel",
            )}
            data-testid="mod-claim-evidence-mask"
          >
            <Icon name="eyeOff" size={11} />
            {t("mask")}
          </Link>
          {ev.mime === "application/pdf" ? (
            <Link
              href={moderationHref("evidence", ev.id)}
              className="inline-flex h-6 items-center gap-1 rounded-xs border border-line px-1.5 text-[11px] font-bold text-muted no-underline hover:bg-panel hover:text-text"
              title={t("pagesTitle")}
              data-testid="mod-claim-evidence-pages"
            >
              <Icon name="clipboard" size={11} />
              {t("pages", { n: ev.pages ?? 0 })}
            </Link>
          ) : ev.viewable && !locked ? (
            <button
              type="button"
              onClick={openOriginal}
              className="inline-flex h-6 items-center gap-1 rounded-xs border border-line bg-transparent px-1.5 text-[11px] font-bold text-muted hover:bg-panel hover:text-text"
              title={t("originalTitle")}
            >
              <Icon name="eye" size={11} />
              {t("original")}
            </button>
          ) : null}
        </span>
      </figcaption>
    </figure>
  );
}
