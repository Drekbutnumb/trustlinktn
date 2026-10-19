"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";

import { Logo } from "@/components/brand";
import {
  HEADER_TRANSITION_NAME,
  ScrollProgress,
  SHARED_ELEMENTS,
  SharedElement,
  usePresence,
} from "@/components/motion";
import { ThemeToggle } from "@/components/theme";
import { Button, Icon } from "@/components/ui";
import { LanguageSwitch, Link, localeLabels, usePathname } from "@/i18n";
import { useAuth } from "@/lib/auth";
import { inPageHash, ROUTES } from "@/lib/routes";
import { cn, composeRefs } from "@/lib/utils";

import { NAV_ITEMS } from "../data";
import { useDismiss } from "../hooks/useDismiss";
import { useModules } from "../hooks/useModules";
import { isNavActive, itemState } from "../nav";
import { ActiveDot } from "./ActiveDot";
import { MenuSheet } from "./MenuSheet";
import { SignupHeaderActions } from "./SignupHeaderActions";
import { UserMenu } from "./UserMenu";

export interface SiteHeaderProps {
  className?: string;
  progress?: boolean;
  menuExtra?: ReactNode;
}

const COLUMN = "mx-auto w-full max-w-[1440px]";

export function SiteHeader({ className, progress = true, menuExtra }: SiteHeaderProps) {
  const t = useTranslations("header");
  const pathname = usePathname();
  const { user, isSignedIn } = useAuth();
  const modules = useModules();
  const signupPage = pathname === ROUTES.signUp;
  const sheetId = useId();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  const closeMenu = useCallback(() => setMenuOpen(false), []);

  if (pathname === ROUTES.signIn) return null;

  return (
    <>
      {progress ? <ScrollProgress /> : null}
      <div aria-hidden="true" className="h-[3px] shrink-0" />

      <header
        className={cn(
          "sticky top-[3px] z-[5] h-[60px] shrink-0 border-b border-line2 bg-header tl-glass xl:h-[76px]",
          className,
        )}
        style={{ viewTransitionName: HEADER_TRANSITION_NAME }}
      >
        <div className={cn(COLUMN, "hidden h-full items-center justify-between px-16 xl:flex")}>
          <Link
            href={ROUTES.landing}
            aria-label={t("home")}
            className="flex items-center rounded-tag"
          >
            <Logo size="md" flagLabel={t("flag")} />
          </Link>

          {signupPage ? null : (
            <nav
              aria-label={t("primaryNav")}
              className="flex gap-1.5 rounded-tile border border-line bg-panel p-1 text-[14.5px] font-semibold tl-nav"
            >
              {NAV_ITEMS.map((item) => {
                const state = itemState(item, modules);
                if (state === "off") return null;
                if (state === "unknown") {
                  return (
                    <span
                      key={item.id}
                      aria-hidden="true"
                      data-nav-pending={item.id}
                      className="invisible flex h-9 items-center px-3.5"
                    >
                      {t(`nav.${item.id}`)}
                    </span>
                  );
                }
                const active = isNavActive(item, pathname);
                const linkProps = {
                  "aria-current": active ? ("page" as const) : undefined,
                  className: cn(
                    "flex h-9 items-center gap-2 rounded-pill px-3.5",
                    active
                      ? "bg-panel2 text-text [box-shadow:inset_0_0_0_1px_var(--line-hi)]"
                      : "text-muted",
                  ),
                };
                const label = (
                  <>
                    {active ? <ActiveDot /> : null}
                    {t(`nav.${item.id}`)}
                  </>
                );
                const hash = inPageHash(item.href, pathname);
                return hash ? (
                  <a key={item.id} href={hash} {...linkProps}>
                    {label}
                  </a>
                ) : (
                  <Link key={item.id} href={item.href} {...linkProps}>
                    {label}
                  </Link>
                );
              })}
            </nav>
          )}

          {signupPage ? (
            <SignupHeaderActions />
          ) : (
            <div className="flex items-center gap-2.5">
              <LanguageSwitch />
              <ThemeToggle label={t("theme.toggle")} />
              {isSignedIn && user ? (
                <UserMenu user={user} />
              ) : (
                <>
                  <Button asChild variant="ghost" className="h-11 px-4 text-[15px] font-semibold">
                    <Link href={ROUTES.signIn}>{t("signIn")}</Link>
                  </Button>
                  <SharedElement name={SHARED_ELEMENTS.signUpCard} kind="trigger">
                    <Button
                      asChild
                      variant="outline"
                      className="h-[46px] px-[18px] text-[15px] font-bold"
                    >
                      <Link href={ROUTES.signUp}>{t("signUp")}</Link>
                    </Button>
                  </SharedElement>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex h-full items-center justify-between px-4 xl:hidden">
          <Link
            href={ROUTES.landing}
            aria-label={t("home")}
            className="flex h-11 items-center rounded-tag"
          >
            <Logo size="sm" flagLabel={t("flag")} />
          </Link>
          <div className="flex items-center gap-1.5">
            <CompactLanguage />
            <button
              ref={menuButtonRef}
              type="button"
              aria-label={t("menu")}
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              aria-controls={menuOpen ? sheetId : undefined}
              onClick={() => setMenuOpen(true)}
              className="flex size-11 cursor-pointer items-center justify-center rounded-md bg-transparent text-text hover:bg-panel2"
            >
              <Icon name="menu" size={22} strokeWidth={2.2} />
            </button>
          </div>
        </div>
      </header>

      <div aria-hidden="true" className={cn(COLUMN, "hidden px-16 xl:block")}>
        <div className="h-px bg-[linear-gradient(90deg,color-mix(in_srgb,var(--red)_70%,transparent),color-mix(in_srgb,var(--red)_12%,transparent)_40%,transparent)] rtl:bg-[linear-gradient(270deg,color-mix(in_srgb,var(--red)_70%,transparent),color-mix(in_srgb,var(--red)_12%,transparent)_40%,transparent)]" />
      </div>

      <MenuSheet
        id={sheetId}
        open={menuOpen}
        onClose={closeMenu}
        returnFocusTo={menuButtonRef}
        extra={menuExtra}
      />
    </>
  );
}

function CompactLanguage() {
  const t = useTranslations("header");
  const locale = useLocale();
  const popoverId = useId();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    if (popoverRef.current?.contains(document.activeElement)) buttonRef.current?.focus();
    setOpen(false);
  }, []);
  useDismiss(open, close, rootRef);
  const popover = usePresence(open);

  useEffect(() => {
    if (!open) return;
    popoverRef.current?.querySelector<HTMLElement>("[aria-current]")?.focus();

    const onFocusIn = (event: FocusEvent) => {
      const root = rootRef.current;
      if (root && event.target instanceof Node && !root.contains(event.target)) setOpen(false);
    };
    document.addEventListener("focusin", onFocusIn);
    return () => document.removeEventListener("focusin", onFocusIn);
  }, [open]);

  return (
    <div ref={rootRef} className="relative flex">
      <button
        ref={buttonRef}
        type="button"
        aria-label={t("language")}
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onClick={() => (open ? close() : setOpen(true))}
        className={cn(
          "relative flex h-9 cursor-pointer items-center rounded-sm border border-line bg-transparent px-2.5 text-[12px] font-semibold text-text hover:bg-panel2",
          "before:absolute before:-inset-[5px]",
          open && "bg-panel2",
          locale === "ar" && "font-arabic",
        )}
      >
        {localeLabels[locale]}
      </button>

      {popover.mounted ? (
        <div
          {...popover.props}
          ref={composeRefs(popoverRef, popover.props.ref)}
          id={popoverId}
          data-slot="language-popover"
          onClick={close}
          className="absolute end-0 top-[calc(100%+16px)] z-20 tl-popover rounded-md bg-panel shadow-md tl-glass tl-origin-top-end"
        >
          <LanguageSwitch />
        </div>
      ) : null}
    </div>
  );
}
