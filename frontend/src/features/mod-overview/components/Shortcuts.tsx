"use client";

import { useFormatter, useTranslations } from "next-intl";

import { Kbd } from "@/components/ui";

import { type PartId, SHORTCUTS } from "../data";
import { useNow } from "../hooks";

/** The keys that act on this part (J / K / Entrée / O move in a list; R and 1-3 everywhere). */
const ON_PART: Record<PartId, readonly string[]> = {
  today: ["next", "prev", "open", "oldest", "refresh", "partToday", "partMine", "partNumbers"],
  mine: ["next", "prev", "open", "oldest", "refresh", "partToday", "partMine", "partNumbers"],
  numbers: ["refresh", "partToday", "partMine", "partNumbers"],
};

/** The keyboard legend under the page (hidden on a phone). */
export function Shortcuts({ part }: { part: PartId }) {
  const t = useTranslations("modOverview.shortcuts");
  return (
    <p
      className="m-0 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line2 pt-3 text-[12px] text-faint max-sm:hidden"
      data-testid="overview-shortcuts"
    >
      <span className="font-mono text-[10.5px] tracking-[0.12em] uppercase">{t("k")}</span>
      {SHORTCUTS.filter((s) => ON_PART[part].includes(s.does)).map((s) => (
        <span key={s.key} className="inline-flex items-center gap-1.5">
          <Kbd>{s.key === "Enter" ? t("enterKey") : s.label}</Kbd>
          {t(s.does)}
        </span>
      ))}
    </p>
  );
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
