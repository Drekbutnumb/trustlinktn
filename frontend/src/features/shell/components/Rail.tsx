"use client";

import { useTranslations } from "next-intl";

import { LogoMark, TunisiaFlag } from "@/components/brand";
import { STILL_PARTS, stillPart } from "@/components/motion";
import { Icon } from "@/components/ui";
import { Link, usePathname } from "@/i18n";
import type { Counters } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import { cn, focusRing } from "@/lib/utils";

import { AccountButton, type AccountInfo } from "./AccountButton";
import {
  badgeCount,
  hrefFor,
  isCurrent,
  menuFor,
  type FrameAudience,
  type MenuItem,
} from "../data";

export interface RailProps {
  audience: FrameAudience;
  counters: Counters | null;
  account: AccountInfo | null;
}

/** Hidden below 900px: the rail keeps its icons only (drawing `.hm-label`); the words stay for
 * screen readers, so every link and button keeps its name. */
const LABEL = "max-[900px]:sr-only";

/**
 * The left menu of every app page (docs/design/home-desktop.dc.html `.hm-rail`): the logo, the
 * menu of this audience with its badges, the claim button (buyer "Réclamation", store
 * "Signaler") or the two ways in for a guest, then the account button at the bottom.
 */
export function Rail({ audience, counters, account }: RailProps) {
  const t = useTranslations("shell");
  const pathname = usePathname();
  const items = menuFor(audience, account?.staff === true);
  const isStore = audience === "store";

  return (
    <nav
      aria-label={t("menu.label")}
      style={stillPart(STILL_PARTS.rail)}
      className="sticky top-0 flex h-svh max-h-[960px] min-h-[720px] flex-col gap-0.5 pt-[26px] pb-[22px] max-[640px]:hidden"
    >
      <Link
        href={ROUTES.home}
        aria-label={t("brand.home")}
        className={cn(
          "mb-3 flex h-[52px] items-center gap-3 rounded-tile px-3 text-text",
          focusRing,
        )}
      >
        <LogoMark size={30} className="shrink-0" />
        <span className={cn("font-display text-[20px] font-bold tracking-[-0.02em]", LABEL)}>
          TrustLink<span className="text-red-text">TN</span>
        </span>
        <TunisiaFlag width={24} label={t("brand.flag")} className={cn("shrink-0", LABEL)} />
      </Link>

      {items.map((item) => (
        <RailItem
          key={item.id}
          item={item}
          href={hrefFor(item, account)}
          current={isCurrent(item, pathname)}
          count={badgeCount(item, counters)}
          badgeText={badgeText(t, item, counters, account?.kind === "storeUnverified")}
          label={t(`menu.${item.id}`)}
        />
      ))}

      {audience === "guest" ? (
        <GuestDoors />
      ) : (
        <Link
          href={ROUTES.newClaim}
          aria-label={isStore ? t("claim.storeAria") : t("claim.buyerAria")}
          title={isStore ? t("claim.storeAria") : t("claim.buyerAria")}
          className={cn(
            "group mt-3.5 flex h-12 items-center gap-3.5 rounded-tile border border-red/50 bg-transparent ps-[11px] pe-3 text-[16px] font-bold text-text transition-[background-color,border-color,color,box-shadow] duration-normal hover:border-red hover:bg-red hover:text-on-red hover:shadow-[0_10px_24px_-8px_color-mix(in_srgb,var(--red)_50%,transparent)] focus-visible:border-red focus-visible:bg-red focus-visible:text-on-red",
            focusRing,
          )}
        >
          <span
            aria-hidden="true"
            className="flex size-[26px] shrink-0 items-center justify-center rounded-full border-[1.5px] border-red-text text-red-text transition-colors duration-normal group-hover:border-on-red group-hover:text-on-red group-focus-visible:border-on-red group-focus-visible:text-on-red"
          >
            <Icon name="plus" size={13} strokeWidth={3} />
          </span>
          <span className={cn("min-w-0 flex-1 truncate", LABEL)}>
            {isStore ? t("claim.store") : t("claim.buyer")}
          </span>
        </Link>
      )}

      <div className="min-h-4 grow" />

      {account ? <AccountButton account={account} /> : null}
    </nav>
  );
}

type ShellT = ReturnType<typeof useTranslations<"shell">>;

/** The badge's words for screen readers ("1 réponse attendue"). */
function badgeText(
  t: ShellT,
  item: MenuItem,
  counters: Counters | null,
  storeToVerify: boolean,
): string {
  const count = badgeCount(item, counters);
  if (!count || !item.badge) return "";
  // A store that is not verified yet has one to-do: the verification itself.
  if (item.badge === "store_to_do" && storeToVerify) return t("badges.store_to_verify");
  return t(`badges.${item.badge}`, { count });
}

interface RailItemProps {
  item: MenuItem;
  href: string;
  current: boolean;
  count: number;
  badgeText: string;
  label: string;
}

function RailItem({ item, href, current, count, badgeText, label }: RailItemProps) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      title={label}
      className={cn(
        "relative flex h-12 items-center gap-3.5 rounded-tile px-3.5 text-[16px] transition-colors duration-fast hover:bg-panel2 hover:text-text",
        current ? "bg-panel2 font-bold text-text" : "font-semibold text-muted",
        focusRing,
      )}
    >
      <span className="relative flex shrink-0">
        <Icon
          name={item.icon}
          size={22}
          strokeWidth={current ? 2.4 : 2}
          className={current ? "text-red" : undefined}
        />
        {count > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -top-[7px] -right-2.5 flex h-[19px] min-w-[19px] items-center justify-center rounded-full border-2 border-bg bg-red px-[5px] text-[11px] font-bold text-on-red rtl:right-auto rtl:-left-2.5"
          >
            {count > 99 ? "99+" : count}
          </span>
        ) : null}
      </span>
      <span className={LABEL}>{label}</span>
      {badgeText ? <span className="sr-only">{badgeText}</span> : null}
    </Link>
  );
}

/** No account: the rail offers the two ways in, nothing else (dispute-desktop, guest). */
function GuestDoors() {
  const t = useTranslations("shell.guest");
  return (
    <>
      <Link
        href={ROUTES.signUp}
        className={cn(
          "mt-3.5 flex h-12 items-center gap-3.5 rounded-tile border border-red bg-red ps-[9px] pe-3 text-[16px] font-bold text-on-red shadow-[0_10px_24px_-8px_color-mix(in_srgb,var(--red)_50%,transparent)] transition-[box-shadow,filter] duration-normal hover:brightness-110",
          focusRing,
        )}
      >
        <span
          aria-hidden="true"
          className="flex size-[30px] shrink-0 items-center justify-center rounded-full bg-black/20"
        >
          <Icon name="user" size={16} strokeWidth={2.4} />
        </span>
        <span className={LABEL}>{t("signUp")}</span>
      </Link>
      <Link
        href={ROUTES.signIn}
        className={cn(
          "mt-2 flex h-[46px] items-center justify-center rounded-strip border border-line text-[15px] font-bold text-text hover:bg-panel2",
          focusRing,
        )}
      >
        <span className={LABEL}>{t("signIn")}</span>
      </Link>
    </>
  );
}
