"use client";

import { useTranslations } from "next-intl";

import { Avatar, Chip } from "@/components/ui";
import { useFormatter } from "@/i18n";

import { CONSOLE_ROUTES } from "../data";
import { usePlatformLabel } from "../hooks/usePlatformLabel";
import type { DetectedPlatform, ReportView } from "../types";
import { ActionRow, HandleLine, PlatformTag } from "./parts";

export interface ConsoleEmptyProps {
  view: ReportView;
  /** The link that was scanned: what the copy button puts on the clipboard. */
  input: string;
  platform: DetectedPlatform | null;
}

/**
 * Nothing on record: "Nouvelle sur notre radar — ça ne veut pas dire sans risque."
 *
 * Facts only: `POST /lookup/store` registers nothing and never confirms that a
 * page exists (api map 3.1), so the drawing's "première fois vue : aujourd'hui"
 * line is not printed. A date shows only when the API gives `store.first_seen`
 * (same "vue depuis" wording as the report header).
 */
export function ConsoleEmpty({ view, input, platform }: ConsoleEmptyProps) {
  const t = useTranslations("console");
  const platformLabel = usePlatformLabel();
  const format = useFormatter();
  return (
    <div className="flex flex-col gap-3 px-6 pt-3.5 pb-5">
      <div className="flex tl-up items-center gap-3">
        <Avatar tone="plain">{view.initial}</Avatar>
        <div className="flex min-w-0 flex-col gap-[3px]">
          <HandleLine handle={view.display} copyText={input} />
          <span className="flex flex-wrap items-center gap-2 text-xs text-muted">
            {platform ? <PlatformTag>{platformLabel(platform)}</PlatformTag> : null}
            {view.firstSeen ? (
              <span>
                {t("report.meta.seenSince", {
                  date: format.dateTime(new Date(view.firstSeen), {
                    month: "long",
                    year: "numeric",
                  }),
                })}
              </span>
            ) : null}
          </span>
        </div>
      </div>
      <div className="flex tl-up2 flex-col gap-1.5 rounded-tile border border-line bg-panel2 px-4 py-3.5">
        <Chip variant="faint" size="md" className="tl-pop self-start px-[11px] py-[5px]">
          {t("empty.chip")}
        </Chip>
        <span className="text-[14.5px] leading-[1.45] font-bold">{t("empty.title")}</span>
        <span className="text-[13.5px] leading-[1.45] text-muted">{t("empty.text")}</span>
      </div>
      <ActionRow href={CONSOLE_ROUTES.addReceipt(input)} className="tl-up3">
        {t("empty.addReceipt")}
      </ActionRow>
      <ActionRow href={CONSOLE_ROUTES.fileClaim} className="tl-up4">
        {t("empty.fileClaim")}
      </ActionRow>
    </div>
  );
}
