"use client";

/**
 * "Publiez ce code sur votre page." (drawing `w.isCode`): the sentence, the code ticket, where to
 * put it (a pick moves the code on the page copy) and the note about removing it afterwards.
 */
import { useTranslations } from "next-intl";
import { useId, type ReactNode } from "react";

import { Icon } from "@/components/ui";
import { cn, focusRing } from "@/lib/utils";

import { SectionLabel } from "./bits";
import { CodeTicket } from "./CodeTicket";
import { PLACES, WINDOW_ICONS, type PlaceId } from "./data";
import styles from "./window.module.css";

export interface CodeScreenProps {
  pageText: string;
  code: string;
  expiresAt: string | null | undefined;
  copied: boolean;
  onCopy: () => void;
  place: PlaceId;
  onPlace: (place: PlaceId) => void;
}

export function CodeScreen({
  pageText,
  code,
  expiresAt,
  copied,
  onCopy,
  place,
  onPlace,
}: CodeScreenProps) {
  const t = useTranslations("setup.window");
  const whereId = useId();
  return (
    <div data-screen="code">
      <p className="m-0 text-[14.5px] leading-[1.6] text-muted">
        {t.rich("code.intro", {
          page: pageText,
          strong: (chunks: ReactNode) => (
            <strong className="text-text">
              <bdi>{chunks}</bdi>
            </strong>
          ),
        })}
      </p>
      <CodeTicket code={code} expiresAt={expiresAt} copied={copied} onCopy={onCopy} />
      <SectionLabel id={whereId}>{t("code.where")}</SectionLabel>
      <div
        role="group"
        aria-labelledby={whereId}
        className="grid grid-cols-3 gap-2.5 max-sm:grid-cols-1"
      >
        {PLACES.map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={place === id}
            onClick={() => onPlace(id)}
            className={cn(
              styles.tile,
              "flex cursor-pointer flex-col items-start gap-[9px] rounded-lg border border-line bg-transparent p-[11px] text-start text-text",
              focusRing,
            )}
          >
            <span className="text-[13.5px] font-bold">{t(`places.${id}.title`)}</span>
            <span className="text-[12px] leading-[1.35] text-muted">{t(`places.${id}.text`)}</span>
          </button>
        ))}
      </div>
      <div className="mt-3.5 flex gap-2.5 rounded-[13px] border border-line2 px-[13px] py-[11px] text-[12.5px] leading-[1.5] text-muted">
        <span className="mt-0.5 flex">
          <Icon name={WINDOW_ICONS.note} size={14} strokeWidth={2.1} />
        </span>
        <span>{t("code.note")}</span>
      </div>
    </div>
  );
}
