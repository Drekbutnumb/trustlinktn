"use client";

import { useTranslations } from "next-intl";

import { Icon } from "@/components/ui";
import { Link, usePathname } from "@/i18n";
import { useAuth } from "@/lib/auth";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { TAB_ITEMS } from "../data";
import { useModules } from "../hooks/useModules";
import { isNavActive, itemState } from "../nav";

export interface MobileTabBarProps {
  className?: string;
}

/**
 * The phone bottom bar of the mobile drawing: Scanner · Communautés · Livraison · Compte,
 * 64px, icon over an 11px label, the current tab in the text colour. Hidden from xl up.
 *
 * Sticky at the bottom of the page: put it last in <body> (after the footer), so it stays
 * on screen while scrolling and never covers the end of the page. "Compte" goes to the
 * account home when signed in, to the sign-in page otherwise. "Communautés" is a link only
 * once the communities module answered, and is left out when it is off (`useModules()`).
 *
 * Not on the sign-up page: a sticky bar under a form (and over the phone keyboard) only gets
 * in the way; the header keeps the menu and the way back.
 */
export function MobileTabBar({ className }: MobileTabBarProps) {
  const t = useTranslations("header");
  const pathname = usePathname();
  const { isSignedIn } = useAuth();
  const modules = useModules();

  if (pathname === ROUTES.signUp || pathname === ROUTES.signIn) return null;

  return (
    <nav
      aria-label={t("tabBar")}
      className={cn(
        "sticky bottom-0 z-[5] mt-auto flex min-h-16 shrink-0 items-center justify-around border-t border-line2 bg-bg pb-[env(safe-area-inset-bottom)] text-[11px] text-muted xl:hidden",
        className,
      )}
    >
      {TAB_ITEMS.map((item) => {
        const state = itemState(item, modules);
        if (state === "off") return null;
        // The mobile drawing's tab icon: 20px, stroke 2.2.
        const icon = <Icon name={item.icon} size={20} strokeWidth={2.2} />;
        if (state === "unknown") {
          // Module not detected yet: keep the tab's place in the bar, offer no link.
          return (
            <span
              key={item.id}
              aria-hidden="true"
              data-nav-pending={item.id}
              className="invisible flex min-w-11 flex-col items-center gap-1 py-1"
            >
              {icon}
              {t(`nav.${item.id}`)}
            </span>
          );
        }
        const href = item.id === "account" && !isSignedIn ? { pathname: ROUTES.signIn } : item.href;
        const active = isNavActive({ href, match: item.match }, pathname);
        return (
          <Link
            key={item.id}
            href={href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex min-w-11 flex-col items-center gap-1 rounded-tag py-1",
              active && "font-semibold text-text",
            )}
          >
            {icon}
            {t(`nav.${item.id}`)}
          </Link>
        );
      })}
    </nav>
  );
}
