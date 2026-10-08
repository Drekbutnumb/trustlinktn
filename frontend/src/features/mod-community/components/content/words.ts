"use client";

import { useTranslations } from "next-intl";

import { type MoreLookupList, useLookupWords } from "@/lib/lookups";

import {
  AI_FLAG_CODES,
  AUTHOR_STATES,
  CONTENT_STATES,
  HIDDEN_BY,
  isKnown,
  KIND_CODES,
  MEDIA_CHECKS,
  REASON_CODES,
  REPORT_SOURCES,
  REPORT_STATES,
  ROLES,
} from "../../data";

/**
 * The words of the codes the API sends (kinds, reasons, states, sources...). A code the list in
 * data.ts does not know yet shows the database's word in the page's locale (report reasons, post
 * kinds, roles: `GET /reference` names), else the API's own label, else the code itself.
 */
export function useCodeWords() {
  const t = useTranslations("modCommunity.codes");
  const lookups = useLookupWords();
  const pick =
    <T extends string>(group: string, list: readonly T[], api?: MoreLookupList) =>
    (code: string | null | undefined, fallback?: string | null) =>
      isKnown(list, code)
        ? t(`${group}.${code}` as "kind.comment")
        : ((api ? lookups.fromApi(api, code) : null) ?? fallback ?? code ?? "—");
  return {
    kind: pick("kind", KIND_CODES, "postKinds"),
    reason: pick("reason", REASON_CODES, "reportReasons"),
    state: pick("state", CONTENT_STATES),
    hiddenBy: pick("hiddenBy", HIDDEN_BY),
    source: pick("source", REPORT_SOURCES),
    reportState: pick("reportState", REPORT_STATES),
    aiFlag: pick("aiFlag", AI_FLAG_CODES),
    mediaCheck: pick("mediaCheck", MEDIA_CHECKS),
    authorState: pick("authorState", AUTHOR_STATES),
    role: pick("role", ROLES, "roles"),
  };
}
