"use client";

import { useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";

import { Logo } from "@/components/brand";
import { HEADER_TRANSITION_NAME, ScrollProgress, SHARED_ELEMENTS, SharedElement, usePresence } from "@/components/motion";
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
  /**
   * Render the fixed 3px scroll-progress line above the header (drawing: the sticky red
   * bar). Pass `false` when the page renders `<ScrollProgress />` itself.
   */
  progress?: boolean;
  /**
   * Extra rows for the phone menu sheet, under its links (the layout passes the assistant's
   * entry: phones have no floating assistant button). See `MenuSheet`'s `extra`.
   */
  menuExtra?: ReactNode;
}

/**
 * The 1440px column of the drawing. On desktop the header, its red hairline and every
 * section share the same 64px side margin (`px-16`), so they align on one line.
 */
const COLUMN = "mx-auto w-full max-w-[1440px]";

/**
 * The site header of the drawings.
 *
 * Desktop (>= xl): sticky glass bar, 76px with its bottom border included (the drawing is
 * `box-sizing: border-box`), `top: 3px` under the scroll-progress line; logo + flag, the
 * pill nav with a red dot on the active item, the FR · ع · EN pill, the sun / moon toggle,
 * "Se connecter" + "Créer un compte" (or the account menu when signed in), then the red
 * hairline under the header. An item of a switchable module ("Communautés") is a link only
 * once the module answered and disappears when it is off (`useModules()`).
 *
 * Page transitions: the header is named apart (`HEADER_TRANSITION_NAME`), so it stays still
 * while the page under it crossfades, and "Créer un compte" is a `SharedElement` that opens into
 * the first card of the sign-up page.
 *
 * On the sign-up page (docs/design/signup-desktop.dc.html) the desktop bar has no pill nav
 * and no "Créer un compte": logo + flag, then "Retour au scan", the language pill, the
 * toggle, "Déjà un compte ?" and a soft red "Se connecter" (`SignupHeaderActions`).
 *
 * Phone (< xl): 60px bar (border included) with the small logo, a compact language button
 * (opens the pill as a popover under it, the row never grows) and a Menu button opening a
 * full-screen sheet with the same links.
 */
export function SiteHeader({ className, progress = true, menuExtra }: SiteHeaderProps) {
  const t = useTranslations("header");
  const pathname = usePathname();
  const { user, isSignedIn } = useAuth();
  const modules = useModules();
  const signupPage = pathname === ROUTES.signUp;
  const sheetId = useId();
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  // Focus goes back to the menu button through the sheet's overlay core (`returnFocusTo`).
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  // The sign-in page draws its own minimal frame (logo, Retour, language, theme).
  if (pathname === ROUTES.signIn) return null;

  return (
    <>
      {progress ? <ScrollProgress /> : null}
      {/* Keeps the header at y = 3px like the drawing, where the progress bar is in the flow. */}
      <div aria-hidden="true" className="h-[3px] shrink-0" />

      <header
        className={cn(
          "sticky top-[3px] z-[5] h-[60px] shrink-0 border-b border-line2 bg-header tl-glass xl:h-[76px]",
          className,
        )}
        // Named apart from the page: it stays still during a page transition (globals.css).
        style={{ viewTransitionName: HEADER_TRANSITION_NAME }}
      >
        {/* ---- desktop ---- */}
        <div className={cn(COLUMN, "hidden h-full items-center justify-between px-16 xl:flex")}>
          <Link href={ROUTES.landing} aria-label={t("home")} className="flex items-center rounded-tag">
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
                  // Module not detected yet: keep the item's place in the pill, offer no link.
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
                // A section of the page we are on ("Comment on vérifie" on the landing): a plain
                // anchor, so the keyboard goes on from the section instead of staying up here.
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
                  {/* 46px outside: the drawing's link is 44px of content plus its 1px border.
                      It opens into the first card of the sign-up page (page transition). */}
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

        {/* ---- phone ---- */}
        <div className="flex h-full items-center justify-between px-4 xl:hidden">
          {/* 44px high: the 28px logo alone is too short a touch target. */}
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

      {/* Red hairline under the header (desktop drawing): 1px, fading to the end of the line. */}
      <div aria-hidden="true" className={cn(COLUMN, "hidden px-16 xl:block")}>
        <div className="h-px bg-[linear-gradient(90deg,color-mix(in_srgb,var(--red)_70%,transparent),color-mix(in_srgb,var(--red)_12%,transparent)_40%,transparent)] rtl:bg-[linear-gradient(270deg,color-mix(in_srgb,var(--red)_70%,transparent),color-mix(in_srgb,var(--red)_12%,transparent)_40%,transparent)]" />
      </div>

      {/* Outside <header>: its backdrop-filter would turn `position: fixed` into a local box. */}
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

/**
 * Phone header language control (mobile drawing: a compact "FR" button). The drawing has no
 * open state of its own: tapping the button opens the full FR · ع · EN pill as a small
 * popover under it, so the header row keeps its width and the Menu button stays on screen on
 * every phone (the pill is 134px: in the row it pushed Menu off a 320 / 360px screen).
 *
 * A disclosure: `aria-expanded` + `aria-controls` on the button, focus moves to the current
 * language when it opens. It closes on a second tap, Escape, a press outside, focus leaving
 * it (Tab) or a language being chosen; focus goes back to the button when it was inside.
 */
function CompactLanguage() {
  const t = useTranslations("header");
  const locale = useLocale();
  const popoverId = useId();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const close = useCallback(() => {
    // The popover unmounts: do not leave the focus on a link that is about to disappear.
    if (popoverRef.current?.contains(document.activeElement)) buttonRef.current?.focus();
    setOpen(false);
  }, []);
  useDismiss(open, close, rootRef);
  const popover = usePresence(open);

  useEffect(() => {
    if (!open) return;
    popoverRef.current?.querySelector<HTMLElement>("[aria-current]")?.focus();

    // Keyboard: once focus lands outside (Tab past the last language), the popover closes.
    // `focusin` and not `blur`: a tap on a link must not close it before its click fires.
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
          // 36px as drawn (phone drawing); the invisible hit zone makes it a 44px touch target.
          // It is measured from the padding box (34px inside the 1px border): 34 + 2 × 5 = 44.
          "before:absolute before:-inset-[5px]",
          open && "bg-panel2",
          locale === "ar" && "font-arabic",
        )}
      >
        {localeLabels[locale]}
      </button>

      {popover.mounted ? (
        // Under the 60px bar (the 36px button is centred in it), its end edge on the button's:
        // it opens towards the logo, so it fits from 320px up, in both directions.
        // Every click inside is on a language link: the popover closes as the page changes.
        <div
          {...popover.props}
          ref={composeRefs(popoverRef, popover.props.ref)}
          id={popoverId}
          data-slot="language-popover"
          onClick={close}
          className="absolute end-0 top-[calc(100%+16px)] z-20 tl-popover tl-origin-top-end rounded-md bg-panel shadow-md tl-glass"
        >
          <LanguageSwitch />
        </div>
      ) : null}
    </div>
  );
}
