"use client";

import { useTranslations } from "next-intl";

import { Led } from "@/components/brand";
import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import { ROUTES } from "@/lib/routes";
import { cn, focusRing } from "@/lib/utils";

import { initialOf, type StaffAccess, type StaffRank } from "../console-data";

export const NARROW_HIDDEN = "max-[900px]:hidden";

export function Avatar({
  name,
  rank,
  size = 40,
  className,
}: {
  name: string;
  rank: StaffRank;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden="true"
      data-rank={rank}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full font-display font-bold",
        rank === "admin"
          ? "bg-[linear-gradient(135deg,var(--red),color-mix(in_srgb,var(--red)_53%,black))] text-on-red"
          : "bg-(image:--avatar-bg) text-(--avatar-text) shadow-[inset_0_0_0_1.5px_var(--line-hi)]",
        className,
      )}
    >
      {initialOf(name) || <Icon name="user" size={Math.round(size * 0.45)} strokeWidth={2.2} />}
    </span>
  );
}

export function RankPlate({
  name,
  rank,
  access,
}: {
  name: string;
  rank: StaffRank;
  access: StaffAccess | null;
}) {
  const t = useTranslations("staffConsole");
  const rankLabel = t(`rank.${rank}`);
  return (
    <Link
      href={ROUTES.consoleAccess}
      aria-label={t("plate.aria", { name, rank: rankLabel })}
      title={t("plate.aria", { name, rank: rankLabel })}
      className={cn(
        "group/plate relative m-2.5 flex items-center gap-3 rounded-tile border border-line bg-panel p-2.5 text-text no-underline transition-[border-color,box-shadow] duration-normal hover:border-line-hi hover:shadow-[0_0_22px_-9px_color-mix(in_srgb,var(--text)_60%,transparent)] max-[900px]:mx-2 max-[900px]:justify-center max-[900px]:p-1.5",
        focusRing,
      )}
      data-testid="console-rank"
      data-rank={rank}
    >
      <Avatar name={name} rank={rank} />
      <span className={cn("flex min-w-0 flex-1 flex-col gap-px", NARROW_HIDDEN)}>
        <span className="truncate text-[13.5px] font-bold">
          <bdi>{name}</bdi>
        </span>
        <span
          className={cn(
            "flex items-center gap-1.5 font-mono text-[10.5px] font-bold tracking-[0.12em] uppercase rtl:tracking-normal",
            rank === "admin" ? "text-red-text" : "text-muted",
          )}
          data-testid="console-rank-label"
        >
          <Icon name="shieldCheck" size={11} strokeWidth={2.4} />
          {rankLabel}
        </span>
        {access ? (
          <span
            className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-muted"
            data-testid="console-code-state"
            data-on={access.email_code_on || undefined}
          >
            <Led on={access.email_code_on} size={6} />
            <span className="truncate">
              {t("plate.code")} · {access.email_code_on ? t("plate.codeOn") : t("plate.codeOff")}
            </span>
            {!access.email_code_on ? (
              <span className="ms-auto shrink-0 text-[11px] font-bold text-red-text group-hover/plate:underline">
                {t("plate.secure")}
              </span>
            ) : null}
          </span>
        ) : null}
      </span>
      <Icon
        name="chevronRight"
        size={14}
        className={cn("shrink-0 text-faint rtl:-scale-x-100", NARROW_HIDDEN)}
      />
    </Link>
  );
}
