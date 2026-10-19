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
        const icon = <Icon name={item.icon} size={20} strokeWidth={2.2} />;
        if (state === "unknown") {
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
