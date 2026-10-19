"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { Link } from "@/i18n";
import type { Tier } from "@/lib/api";
import { storeHref } from "@/lib/routes";
import { TIER_LOOK } from "@/lib/tiers";
import { cn } from "@/lib/utils";

export interface StoreRef {
  name: string;
  slug?: string | null;
  tier?: string | null;
  verification_kind?: "social" | "native" | null;
}

function isTier(code: string | null | undefined): code is Tier {
  return !!code && code in TIER_LOOK;
}

export function LevelDot({ tier, className }: { tier?: string | null; className?: string }) {
  const tiers = useTranslations("tiers");
  if (!isTier(tier)) return null;
  const label = tiers(`${tier}.label`);
  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      className={cn("inline-block size-[7px] shrink-0 rounded-full", className)}
      style={{ background: `var(${TIER_LOOK[tier].color})` }}
    />
  );
}

export function useLevelName(): (tier?: string | null) => string {
  const tiers = useTranslations("tiers");
  return (tier) => (isTier(tier) ? tiers(`${tier}.label`) : "");
}

export function VerifiedTick({
  kind,
  size = 13,
  className,
}: {
  kind?: "social" | "native" | null;
  size?: number;
  className?: string;
}) {
  const t = useTranslations("market.window");
  const label = kind === "native" ? t("verifiedHere") : t("verified");
  return (
    <span role="img" aria-label={label} title={label} className={cn("inline-flex", className)}>
      <Icon name="verify" size={size} strokeWidth={2.4} />
    </span>
  );
}

export function StoreName({
  store,
  className,
  onNavigate,
}: {
  store: StoreRef;
  className?: string;
  onNavigate?: () => void;
}) {
  const t = useTranslations("market.store");
  if (!store.slug) return <span className={cn("truncate", className)}>{store.name}</span>;
  return (
    <Link
      href={storeHref(store.slug)}
      title={t("page")}
      onClick={(e) => {
        e.stopPropagation();
        onNavigate?.();
      }}
      className={cn(
        "truncate text-inherit underline decoration-line-hi underline-offset-[3px]",
        className,
      )}
      data-testid="store-link"
    >
      {store.name}
    </Link>
  );
}

export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/);
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
}
