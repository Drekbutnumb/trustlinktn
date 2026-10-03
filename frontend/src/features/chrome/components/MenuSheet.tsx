"use client";

import { useTranslations } from "next-intl";
import { useCallback, type ReactNode, type RefObject } from "react";

import { Logo } from "@/components/brand";
import { ThemeToggle } from "@/components/theme";
import { Button, Icon, ModalLayer, ModalRoot, Mono, type ModalLayerProps } from "@/components/ui";
import { LanguageSwitch, Link, usePathname } from "@/i18n";
import { useAuth } from "@/lib/auth";
import { ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import { NAV_ITEMS } from "../data";
import { useModules } from "../hooks/useModules";
import { useSignOut } from "../hooks/useSignOut";
import { isNavActive, itemState } from "../nav";
import { ActiveDot } from "./ActiveDot";
import { Avatar } from "./Avatar";
import { AccountName, accountName } from "./UserMenu";

export interface MenuSheetProps {
  id: string;
  open: boolean;
  /** Stable callback (useCallback): sets `open` to false (Escape, the X button, every link). */
  onClose: () => void;
  /**
   * The menu button: the overlay core gives it the focus back once the sheet closes (do not
   * focus it from `onClose`: while the sheet is open its focus trap would pull focus back in).
   */
  returnFocusTo?: RefObject<HTMLElement | null>;
  /**
   * Extra rows under the links, given by the layout (the assistant on phones, which has no
   * floating button there). Buttons or links in the style of the rows above; a click on one
   * of them closes the sheet, like the links.
   */
  extra?: ReactNode;
}

/** The drawing's `tl-up` rise (14px + fade) on the shared overlay timings (250 ms in, 120 ms out). */
const RISE: ModalLayerProps["variants"] = {
  hidden: { opacity: 0, y: 14 },
  visible: { opacity: 1, y: 0 },
};

/**
 * Phone menu: a full-screen sheet with the same links as the desktop pill nav, the account
 * links (or sign-in / sign-up), the language pill and the theme toggle. Every link closes
 * the sheet on click.
 *
 * Built on the shared overlay core (`ModalRoot` + `ModalLayer` from `@/components/ui`), so
 * it behaves like every Dialog / Sheet of the app: portal, `role="dialog"` + `aria-modal`,
 * focus moves to the close button (`data-autofocus`), Tab wraps inside, focus returns on
 * close, Escape closes the top-most layer only, and the page behind cannot scroll (body
 * lock + Lenis stopped, reference counted across nested layers).
 */
export function MenuSheet({ id, open, onClose, returnFocusTo, extra }: MenuSheetProps) {
  const t = useTranslations("header");
  const pathname = usePathname();
  const { user, isSignedIn } = useAuth();
  const modules = useModules();
  const { signOut, busy } = useSignOut(onClose);

  // Controlled root: the header owns the open state; the core only ever asks to close.
  const onOpenChange = useCallback(
    (next: boolean) => {
      if (!next) onClose();
    },
    [onClose],
  );

  return (
    <ModalRoot open={open} onOpenChange={onOpenChange}>
      <ModalLayer
        id={id}
        aria-label={t("menu")}
        variants={RISE}
        frameClassName="xl:hidden"
        backdropClassName="xl:hidden"
        className="flex h-full w-full flex-col overflow-y-auto bg-bg text-text"
        focus={returnFocusTo ? { returnFocusTo } : undefined}
      >
        <div className="flex h-[60px] shrink-0 items-center justify-between border-b border-line2 px-4">
          {/* 44px high, like the header's logo link: the 28px logo alone is too short to tap. */}
          <Link
            href={ROUTES.landing}
            aria-label={t("home")}
            onClick={onClose}
            className="flex h-11 items-center rounded-tag"
          >
            <Logo size="sm" flagLabel={t("flag")} />
          </Link>
          <button
            type="button"
            data-autofocus=""
            aria-label={t("closeMenu")}
            onClick={onClose}
            className="flex size-11 cursor-pointer items-center justify-center rounded-md bg-transparent text-text hover:bg-panel2"
          >
            <Icon name="close" size={22} strokeWidth={2.2} />
          </button>
        </div>

        <nav aria-label={t("primaryNav")} className="flex flex-col gap-1 px-4 pt-4">
          {NAV_ITEMS.map((item) => {
            // A switchable module's link shows only once the module answered (404 = off).
            if (itemState(item, modules) !== "on") return null;
            const active = isNavActive(item, pathname);
            return (
              <Link
                key={item.id}
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={onClose}
                className={cn(
                  "flex h-12 items-center gap-2.5 rounded-md px-3.5 text-[17px] font-semibold",
                  active
                    ? "bg-panel2 text-text [box-shadow:inset_0_0_0_1px_var(--line-hi)]"
                    : "text-muted hover:bg-panel2 hover:text-text",
                )}
              >
                {active ? <ActiveDot /> : null}
                {t(`nav.${item.id}`)}
              </Link>
            );
          })}
        </nav>

        {extra ? (
          // The click comes from a real button or link inside (keyboard included); the wrapper
          // only closes the sheet. The 4px row gap is a margin on each entry, so the block takes
          // no room while its entries render nothing or are not displayed.
          <div data-slot="menu-extra" className="flex flex-col px-4 *:mt-1" onClick={onClose}>
            {extra}
          </div>
        ) : null}

        <div className="mt-4 flex flex-col gap-2 border-t border-line2 px-4 pt-4">
          {isSignedIn && user ? (
            <>
              <span className="flex items-center gap-3 px-1 pb-1">
                <Avatar name={accountName(user)} size="md" />
                <span className="flex min-w-0 flex-col">
                  <AccountName user={user} className="truncate text-[15px] font-bold" />
                  <Mono className="text-[12px] text-muted">{user.phone}</Mono>
                </span>
              </span>
              <Button asChild variant="outline" size="lg" className="w-full text-[15px]">
                <Link href={ROUTES.home} onClick={onClose}>
                  {t("mySpace")}
                </Link>
              </Button>
              <Button
                variant="subtle"
                size="lg"
                className="w-full text-[15px]"
                onClick={() => void signOut()}
                loading={busy}
              >
                {t("signOut")}
              </Button>
            </>
          ) : (
            <>
              <Button asChild variant="outline" size="lg" className="w-full text-[15px]">
                <Link href={ROUTES.signUp} onClick={onClose}>
                  {t("signUp")}
                </Link>
              </Button>
              <Button
                asChild
                variant="ghost"
                size="lg"
                className="w-full text-[15px] font-semibold"
              >
                <Link href={ROUTES.signIn} onClick={onClose}>
                  {t("signIn")}
                </Link>
              </Button>
            </>
          )}
        </div>

        <div className="mt-auto flex items-center justify-between gap-3 border-t border-line2 px-4 py-4">
          <LanguageSwitch />
          <ThemeToggle label={t("theme.toggle")} />
        </div>
      </ModalLayer>
    </ModalRoot>
  );
}
