"use client";

import { useTranslations } from "next-intl";

import { ThemeToggle } from "@/components/theme";
import { Icon } from "@/components/ui";
import { LanguageSwitch, Link } from "@/i18n";
import { useAuth } from "@/lib/auth";
import { ROUTES } from "@/lib/routes";
import { cn, focusRing } from "@/lib/utils";

import { UserMenu } from "./UserMenu";

export function SignupHeaderActions() {
  const t = useTranslations("header");
  const { user, isSignedIn } = useAuth();

  return (
    <div data-slot="signup-header-actions" className="flex items-center gap-2.5">
      <Link
        href={ROUTES.landing}
        className={cn(
          "flex h-11 items-center gap-2 rounded-md px-3.5 text-[14.5px] font-semibold text-muted transition-colors duration-200 hover:text-text",
          focusRing,
        )}
      >
        <Icon name="arrowLeft" size={16} strokeWidth={2.2} className="rtl:-scale-x-100" />
        {t("signup.back")}
      </Link>
      <LanguageSwitch />
      <ThemeToggle label={t("theme.toggle")} />
      {isSignedIn && user ? (
        <UserMenu user={user} />
      ) : (
        <>
          <span className="ps-1.5 text-[14.5px] text-muted">{t("signup.haveAccount")}</span>
          <Link
            href={ROUTES.signIn}
            data-slot="signup-sign-in"
            className={cn(
              "flex h-[46px] items-center gap-[7px] rounded-md border border-red/38 bg-red/8 px-4 text-[15px] font-bold text-red-text",
              "transition-[background-color,border-color] duration-200 hover:border-red/60 hover:bg-red/16",
              focusRing,
            )}
          >
            {t("signIn")}
            <Icon name="arrowRight" size={14} strokeWidth={2.4} className="rtl:-scale-x-100" />
          </Link>
        </>
      )}
    </div>
  );
}
