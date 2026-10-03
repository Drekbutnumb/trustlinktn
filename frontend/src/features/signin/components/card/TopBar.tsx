"use client";

/**
 * The sign-in page's own minimal frame (the site header is hidden on this page): logo + flag
 * (home), a thin divider and "← Retour" top left; the language pill and the theme button top
 * right. Positioned as drawn from md up; a plain row on phones (the mark alone, "Retour" as an
 * icon), so nothing scrolls sideways at 375px.
 */
import { useTranslations } from "next-intl";

import { Logo, LogoMark, type CSSVarStyle } from "@/components/brand";
import { ThemeToggle } from "@/components/theme";
import { Icon } from "@/components/ui";
import { LanguageSwitch } from "@/i18n";
import { Link } from "@/i18n/navigation";
import { ROUTES } from "@/lib/routes";
import { cn, focusRing } from "@/lib/utils";

import styles from "../../signin.module.css";

/** Drawing: wordmark 21px on this page (the header's is 22px). */
const LOGO_VARS: CSSVarStyle = { "--tl-logo-fs": "21px" };

export interface TopBarProps {
  /** Where "Retour" goes: the `?next=` path, else the home page. */
  backHref: string;
}

export function TopBar({ backHref }: TopBarProps) {
  const t = useTranslations("signin.page");
  return (
    <div className="relative z-[2] flex items-center justify-between gap-3 px-4 pt-4 md:contents">
      <div className="flex min-w-0 items-center gap-3 md:absolute md:start-12 md:top-8 md:z-[2] md:gap-[18px]">
        <Link
          href={ROUTES.landing}
          aria-label={t("home")}
          data-slot="home"
          className={cn("flex items-center rounded-sm", focusRing)}
        >
          <span className="hidden sm:flex">
            <Logo size="md" flagLabel={t("flag")} className={styles.logo} style={LOGO_VARS} />
          </span>
          {/* A wrapper carries the breakpoint: the brand module's own `display` wins over a
              utility put on the mark itself. */}
          <span className="flex sm:hidden">
            <LogoMark size={32} />
          </span>
        </Link>
        <span aria-hidden="true" className="hidden h-6 w-px bg-line sm:block" />
        <Link
          href={backHref}
          data-slot="back"
          aria-label={t("back")}
          className={cn(
            styles.back,
            "flex h-10 shrink-0 items-center gap-[7px] rounded-md border border-line bg-panel ps-2.5 pe-3.5 text-[14px] font-bold text-muted max-sm:size-11 max-sm:justify-center max-sm:p-0",
            focusRing,
          )}
        >
          <Icon name="arrowLeft" size={15} strokeWidth={2.4} className="rtl:-scale-x-100" />
          <span aria-hidden="true" className="max-sm:hidden">
            {t("back")}
          </span>
        </Link>
      </div>
      <div className="flex shrink-0 items-center gap-2.5 md:absolute md:end-12 md:top-8 md:z-[2]">
        <LanguageSwitch className="bg-panel" />
        <ThemeToggle label={t("theme")} className={styles.themeToggle} />
      </div>
    </div>
  );
}
