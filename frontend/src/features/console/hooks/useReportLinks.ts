"use client";

import { useTranslations } from "next-intl";

import { shareFacts } from "../labels";
import type { ReportView } from "../types";
import { buildPermalink, whatsappShareUrl } from "../view";
import { useLocationBase } from "./useLocationBase";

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
