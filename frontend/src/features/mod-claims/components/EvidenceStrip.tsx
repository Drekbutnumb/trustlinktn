"use client";

import { useTranslations } from "next-intl";

import { Icon, Spinner, type IconName } from "@/components/ui";
import { cn } from "@/lib/utils";

import type { ClaimCase } from "../api";
import {
  stripFiles,
  targetNounOf,
  targetSummary,
  type FileCheck,
  type StripFile,
  type TargetNoun,
} from "../data";
import { useThumb } from "./thumbs";

/** Each check result as a small mono tag: an icon and a tone (never green or red: facts). */
const CHECK_LOOK: Record<FileCheck, { icon: IconName; tone: string }> = {
  found: { icon: "check", tone: "text-text" },
  not_found: { icon: "close", tone: "text-muted" },
  no_text: { icon: "minus", tone: "text-faint" },
  pending: { icon: "clock", tone: "text-faint" },
  unchecked: { icon: "circleDash", tone: "text-faint" },
  reply: { icon: "chat", tone: "text-faint" },
};

/**
 * Right under the title: every file of the thread as a 96 px picture (P1, P2... as the tiles
 * below), each with what the automatic check read about the reported target (found in it or not,
 * no text read, still reading, not checked yet; the other side's files are marked as replies).
 * A picture leads to its tile in the entries (its words, the original, the masking). Facts only:
 * the moderator still confirms.
 */
export function EvidenceStrip({ c }: { c: ClaimCase }) {
  const t = useTranslations("modClaims.strip");
  const files = stripFiles(c);
  if (!files.length) return null;
  const target = targetNounOf(c);
  const sum = targetSummary(c, files);
  return (
    <div className="mt-4" data-testid="mod-claim-strip">
      <p className="m-0 font-mono text-[10.5px] tracking-[0.08em] text-muted uppercase">
        {t("title", { n: files.length })}
        <span aria-hidden> · </span>
        <span className="text-text" data-testid="mod-claim-strip-summary">
          {sum.ran ? t("summary", { target, found: sum.found, files: sum.files }) : t("notRun")}
        </span>
      </p>
      <ul className="m-0 mt-2 flex list-none gap-2 overflow-x-auto p-0 pb-1">
        {files.map((f) => (
          <Thumb key={f.ev.id} f={f} target={target} />
        ))}
      </ul>
    </div>
  );
}

function Thumb({ f, target }: { f: StripFile; target: TargetNoun }) {
  const t = useTranslations("modClaims.strip");
  const { ev } = f;
  const image = ev.mime.startsWith("image/") && ev.viewable;
  const thumb = useThumb(image ? ev.id : null);
  const look = CHECK_LOOK[f.check];
  const said = t(`says.${f.check}` as "says.found", { target });
  return (
    <li className="flex w-24 shrink-0 flex-col gap-1">
      <a
        href={`#ev-${ev.id}`}
        className="relative block size-24 overflow-hidden rounded-tile border border-line bg-input no-underline hover:border-line-hi"
        aria-label={t("open", { n: f.number, says: said })}
        data-testid="mod-claim-strip-file"
        data-check={f.check}
      >
        {image && thumb.data ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumb.data} alt="" className="size-full object-cover" loading="lazy" />
        ) : (
          <span className="grid size-full place-items-center text-muted">
            {image && thumb.loading ? (
              <Spinner />
            ) : (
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
            )}
          </span>
        )}
        <span className="absolute start-1 top-1 rounded-xs bg-pop px-1 py-px font-mono text-[10px] font-bold text-text">
          P{f.number}
        </span>
      </a>
      <span
        title={said}
        className={cn(
          "inline-flex min-w-0 items-start gap-1 font-mono text-[10px] leading-tight",
          look.tone,
        )}
      >
        <Icon name={look.icon} size={10} className="mt-px shrink-0" />
        <span className="min-w-0">{t(`tags.${f.check}` as "tags.found", { target })}</span>
      </span>
    </li>
  );
}
