"use client";

import { useTranslations } from "next-intl";

import { LogoMark } from "@/components/brand";
import { ThemeToggle } from "@/components/theme";
import { Icon } from "@/components/ui";
import { LanguageSwitch, Link } from "@/i18n";
import { ROUTES } from "@/lib/routes";
import { cn, focusRing } from "@/lib/utils";

import { HEALTH_HREF, type StaffAccess, type StaffRank } from "../console-data";
import { HEALTH_TONE, type HealthState } from "../health";
import { AccountMenu } from "./AccountMenu";

const TONE_DOT = {
  green: "bg-green shadow-green-dot",
  amber: "bg-warn-text",
  red: "bg-red",
  muted: "bg-line-hi",
} as const;

export function HealthLine({ state }: { state: HealthState }) {
  const t = useTranslations("staffConsole.health");
  const tone = HEALTH_TONE[state];
  return (
    <Link
      href={HEALTH_HREF}
      title={t("open")}
      className={cn(
        "flex h-8 items-center gap-2 rounded-md border border-line px-2.5 text-[12px] font-semibold text-muted no-underline transition-colors duration-fast hover:border-line-hi hover:text-text max-[900px]:px-2",
        focusRing,
      )}
      data-testid="console-health"
      data-state={state}
    >
      <span
        aria-hidden="true"
        className={cn(
          "size-[7px] shrink-0 rounded-full",
          TONE_DOT[tone],
          state === "unknown" && "tl-pulse",
        )}
      />
      <span className="max-[900px]:sr-only">{t(state)}</span>
    </Link>
  );
}

export function TopStrip({
  name,
  rank,
  access,
  health,
}: {
  name: string;
  rank: StaffRank;
  access: StaffAccess | null;
  health: HealthState;
}) {
  const t = useTranslations("staffConsole");
  return (
    <>
      <header
        className="sticky top-0 z-40 flex h-[54px] shrink-0 items-center gap-3 border-b border-line2 bg-header px-4 tl-glass"
        data-testid="console-strip"
      >
        <Link
          href={ROUTES.moderation}
          aria-label={t("strip.home")}
          className={cn("flex h-9 items-center gap-2.5 rounded-md px-1 text-text no-underline", focusRing)}
        >
          <LogoMark size={26} />
          <span className="font-display text-[17px] font-bold tracking-[-0.02em] max-[640px]:sr-only">
            TrustLink<span className="text-red-text">TN</span>
          </span>
          <span aria-hidden="true" className="h-5 w-px bg-line max-[640px]:hidden" />
          <span className="flex items-center gap-1.5 font-mono text-[11px] font-bold tracking-[0.16em] text-red-text uppercase rtl:tracking-normal">
            <span aria-hidden="true" className="size-1.5 rounded-full bg-red" />
            {t("tag")}
          </span>
        </Link>
        <span className="flex-1" />
        <HealthLine state={health} />
        <Link
          href={ROUTES.landing}
          title={t("strip.site")}
          aria-label={t("strip.site")}
          className={cn(
            "grid size-9 place-items-center rounded-md border border-line text-muted hover:border-line-hi hover:text-text max-[640px]:hidden",
            focusRing,
          )}
        >
          <Icon name="share" size={14} />
        </Link>
        <LanguageSwitch className="bg-panel" />
        <ThemeToggle label={t("strip.theme")} className="size-9 bg-panel" />
        <AccountMenu name={name} rank={rank} access={access} />
      </header>
    </>
  );
}
