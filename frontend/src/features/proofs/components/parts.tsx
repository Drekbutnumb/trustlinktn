"use client";

import { Video } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { useLookupWords } from "@/lib/lookups";
import { disputeHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import type { KeptFile } from "../api";
import { clockLabel, shortHash } from "../rules";

/** A section's small title, as on the order page. */
export function Kicker({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2.5", className)}>
      <h2 className="m-0 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint uppercase">
        {children}
      </h2>
      <span
        aria-hidden
        className="h-px flex-1 bg-[linear-gradient(90deg,var(--line),transparent)]"
      />
    </div>
  );
}

/** An evidence kind's name (the lookup's words, else the code made readable). */
export function useKindName(): (code: string) => string {
  const lookups = useLookupWords();
  return (code) => lookups.kind(code) ?? code.replace(/_/g, " ");
}

/** The picture of a kept file: the image itself (a short-lived link), else its type's icon. */
export function FileThumb({ file, className }: { file: KeptFile; className?: string }) {
  const t = useTranslations("proofs.file");
  const ev = file.evidence;
  const image = ev.mime.startsWith("image/");
  const video = ev.mime.startsWith("video/");
  return (
    <span className={cn("relative block overflow-hidden bg-panel2", className)}>
      {image && file.view_url ? (
        // eslint-disable-next-line @next/next/no-img-element -- a short-lived private link, never optimised
        <img src={file.view_url} alt="" className="size-full object-cover" />
      ) : (
        <span className="grid size-full place-items-center text-faint">
          {video ? (
            <Video size={30} strokeWidth={1.5} aria-hidden="true" />
          ) : (
            <Icon name={image ? "picture" : "clipboard"} size={30} strokeWidth={1.4} />
          )}
        </span>
      )}
      {video ? (
        <span className="absolute start-1.5 bottom-1.5 flex h-[19px] items-center gap-1 rounded-xs bg-black/75 px-1.5 font-mono text-[11px] font-semibold text-on-photo">
          {ev.video?.duration_label ?? t("video")}
        </span>
      ) : null}
    </span>
  );
}

/** What is known about a kept file: filmed here with the server's times, its level, its claim. */
export function FileFacts({ file }: { file: KeptFile }) {
  const t = useTranslations("proofs.file");
  const format = useFormatter();
  const rec = file.recording;
  const time = (iso: string) =>
    format.dateTime(new Date(iso), { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return (
    <div className="flex flex-col gap-1 text-[11.5px] leading-[1.45] text-muted">
      <span className="flex flex-wrap items-center gap-1.5">
        <span
          className="inline-flex h-[19px] items-center rounded-tag border border-line px-1.5 font-mono text-[10.5px] font-semibold text-text"
          data-testid="proof-level"
        >
          {t("level", { n: file.evidence.strength_level })}
        </span>
        {file.captured_in_app ? (
          <span
            className="inline-flex h-[19px] items-center gap-1 rounded-tag border border-ok-line px-1.5 text-[10.5px] font-bold text-green"
            data-testid="proof-captured"
          >
            <Icon name="check" size={10} strokeWidth={3} />
            {t("captured")}
          </span>
        ) : null}
      </span>
      {rec ? (
        <>
          <span data-testid="proof-times">
            {t("times", {
              start: time(rec.started_at),
              end: rec.stopped_at ? time(rec.stopped_at) : "—",
            })}
            {rec.seconds != null ? ` · ${clockLabel(rec.seconds)}` : ""}
          </span>
          {rec.sha256 ? (
            <span className="font-mono" title={rec.sha256}>
              {t("hash", { hash: shortHash(rec.sha256) })}
            </span>
          ) : null}
          {rec.fits === false ? <span className="text-warn-text">{t("fitsNo")}</span> : null}
        </>
      ) : null}
      {file.rating ? <span>{t(`rating.${file.rating.status as "pending"}`)}</span> : null}
      {file.in_claim ? (
        <Link
          href={disputeHref(file.in_claim.claim_id)}
          className="font-bold text-text hover:underline"
          data-testid="proof-in-claim"
        >
          {t("inClaim")}
          {file.in_claim.case_number ? ` ${file.in_claim.case_number}` : ""} ›
        </Link>
      ) : null}
    </div>
  );
}
