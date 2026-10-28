"use client";

import { useTranslations } from "next-intl";

import { LogoMark } from "@/components/brand";
import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { ROUTES } from "@/lib/routes";
import { cn, focusRing } from "@/lib/utils";

import type { StaffRank } from "../console-data";

export function StaffBar({ rank, name }: { rank: StaffRank; name: string }) {
  const t = useTranslations("staffConsole");
  return (
    <div
      className="sticky top-0 z-30 flex h-11 items-center gap-3 border-b border-line2 bg-header px-4 tl-glass"
      data-testid="staff-bar"
    >
      <Link
        href={ROUTES.moderation}
        className={cn(
          "flex h-8 items-center gap-2 rounded-md border border-line-hi bg-panel px-3 text-[13px] font-bold text-text no-underline hover:bg-panel2",
          focusRing,
        )}
        data-testid="staff-bar-back"
      >
        <Icon name="arrowLeft" size={14} strokeWidth={2.4} className="rtl:-scale-x-100" />
        {t("staffBar.back")}
      </Link>
      <span className="truncate text-[12.5px] text-muted max-sm:hidden">
        {t("staffBar.viewing", { rank: t(`rank.${rank}`) })}
      </span>
      <span className="flex-1" />
      <span className="flex items-center gap-2 font-mono text-[10.5px] font-bold tracking-[0.14em] text-muted uppercase rtl:tracking-normal">
        <LogoMark size={18} />
        <span className="text-red-text">{t("tag")}</span>
        <span aria-hidden="true" className="h-3.5 w-px bg-line" />
        <bdi className="font-sans text-[12px] font-bold tracking-normal text-text normal-case">
          {name}
        </bdi>
      </span>
    </div>
  );
}
