"use client";

import { useTranslations } from "next-intl";

import { STILL_PARTS, stillPart } from "@/components/motion";
import { Icon } from "@/components/ui";
import { Link, usePathname } from "@/i18n";
import { cn, focusRing } from "@/lib/utils";

import type { AccountInfo } from "./AccountButton";
import { hrefFor, isCurrent, tabsFor, type FrameAudience } from "../data";

/**
 * The phone's bottom bar under 640px (home-desktop `.hm-tabbar`): Accueil, Vérifier, Réclamer,
 * Communautés, Profil; the left menu is hidden there.
 */
export function AppTabBar({
  audience,
  account,
}: {
  audience: FrameAudience;
  account: AccountInfo | null;
}) {
  const t = useTranslations("shell.tabs");
  const pathname = usePathname();

  return (
    <nav
      aria-label={t("label")}
      style={stillPart(STILL_PARTS.tabBar)}
      className="fixed inset-x-0 bottom-0 z-20 hidden h-16 items-center justify-around border-t border-line bg-header tl-glass max-[640px]:flex"
    >
      {tabsFor(audience).map((tab) => {
        const on = isCurrent(tab, pathname);
        const href = hrefFor(tab, account);
        return (
          <Link
            key={tab.id}
            href={href}
            aria-current={on ? "page" : undefined}
            className={cn(
              "flex min-h-11 min-w-11 flex-col items-center justify-center gap-[3px] rounded-md text-[11px] font-semibold",
              on ? "text-text" : "text-muted",
              focusRing,
            )}
          >
            <Icon
              name={tab.icon}
              size={22}
              strokeWidth={on ? 2.4 : 2}
              className={on ? "text-red" : undefined}
            />
            {t(tab.id)}
          </Link>
        );
      })}
    </nav>
  );
}
