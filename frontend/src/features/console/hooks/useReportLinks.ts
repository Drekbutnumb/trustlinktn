"use client";

import { useTranslations } from "next-intl";

import { shareFacts } from "../labels";
import type { ReportView } from "../types";
import { buildPermalink, whatsappShareUrl } from "../view";
import { useLocationBase } from "./useLocationBase";

/**
 * The permalink of the scan and the WhatsApp share link with the facts. Shared by the
 * desktop report and the phone card (`ConsoleReportCompact`) so both share the same text:
 * "TrustLinkTN · <identifier> · <level> · <facts> · <link>", the facts being the tiles'
 * (`shareFacts` in `labels.ts`).
 */
export function useReportLinks(
  view: ReportView,
  input: string,
): { permalink: string; shareUrl: string } {
  const t = useTranslations("console");
  const tCommon = useTranslations("common");
  const base = useLocationBase();
  const permalink = base
    ? buildPermalink(input, new URL(base).origin, new URL(base).pathname)
    : buildPermalink(input, "", "/");
  const level = t(`tiers.${view.tier}.label`);
  const facts = shareFacts(t, view).join(` ${tCommon("separator")} `);
  const shareUrl = whatsappShareUrl(
    t("report.shareText", { handle: view.display, level, facts, link: permalink }),
  );
  return { permalink, shareUrl };
}
