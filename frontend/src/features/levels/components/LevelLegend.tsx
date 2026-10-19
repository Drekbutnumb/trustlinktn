import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

export function LevelLegend({ className }: { className?: string }) {
  const t = useTranslations("levels");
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
