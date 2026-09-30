import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

/**
 * The four legend lines under the hairline: direction of the line, the two
 * branches (their names in the text colour / green), and the reminder that the
 * site shows facts, never a label (the wording itself quotes no label word: the
 * hard rule and the e2e guard `expectNoLabels` apply to the whole public page).
 * On narrow screens the direction line says "vers le bas" because the map is a
 * vertical list there.
 */
export function LevelLegend({ className }: { className?: string }) {
  const t = useTranslations("levels");
  // Both tags are accepted in both lines so a translation using <b> where the source
  // uses <g> (or the reverse) still renders: <b> = bold in the text colour, <g> = bold green.
  const tags = {
    b: (chunks: ReactNode) => <span className="font-bold text-text">{chunks}</span>,
    g: (chunks: ReactNode) => <span className="font-bold text-green">{chunks}</span>,
  };

  return (
    <div
      className={cn(
        "flex flex-wrap gap-x-[22px] gap-y-2 border-t border-line2 pt-[14px] text-[13px] font-medium text-muted",
        className,
      )}
    >
      <span>
        <span className="hidden md:inline">{t("legend.more")}</span>
        <span className="md:hidden">{t("legend.moreVertical")}</span>
      </span>
      <span>{t.rich("legend.contested", tags)}</span>
      <span>{t.rich("legend.resolved", tags)}</span>
      <span className="md:ms-auto">{t("legend.noLabel")}</span>
    </div>
  );
}
