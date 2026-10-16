"use client";

import { useTranslations } from "next-intl";

import { useFormatter } from "@/i18n";

import { type PartId, SHORTCUTS } from "../data";
import { useNow } from "../hooks";


/** The keys that act on this part (J / K / Entrée / O move in a list; R and 1-3 everywhere). */
const ON_PART: Record<PartId, readonly string[]> = {
  today: ["next", "prev", "open", "oldest", "partToday", "partMine", "partNumbers"],
  mine: ["next", "prev", "open", "oldest", "partToday", "partMine", "partNumbers"],
  numbers: ["partToday", "partMine", "partNumbers"],
};

/** The page's keys for the "?" popover of the frame (R and ? are the frame's own lines). */
export function useHelpKeys(part: PartId): { keys: string[]; label: string }[] {
  const t = useTranslations("modOverview.shortcuts");
  return SHORTCUTS.filter((s) => ON_PART[part].includes(s.does)).map((s) => ({
    keys: [s.key === "Enter" ? t("enterKey") : s.label],
    label: t(s.does),
  }));
}

/** "à jour il y a 20 s": when the page last asked the API (its own clock, not the page's). */
export function Since({ at }: { at: number }) {
  const t = useTranslations("modOverview");
  const format = useFormatter();
  const now = useNow(10_000);
  return (
    <span data-testid="overview-since">
      {t("since", { when: format.relativeTime(new Date(at), { now: Math.max(now, at) }) })}
    </span>
  );
}
