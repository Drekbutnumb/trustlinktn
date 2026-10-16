"use client";

import { useTranslations } from "next-intl";
import { useCallback, useId, useRef, useState, type KeyboardEvent } from "react";

import { usePresence } from "@/components/motion";
import { Icon, Mono } from "@/components/ui";
import { Link } from "@/i18n";
import type { AuthUser } from "@/lib/auth";
import { ROUTES } from "@/lib/routes";
import { cn, composeRefs, focusRing } from "@/lib/utils";

import { Avatar } from "./Avatar";
import { useDismiss } from "../hooks/useDismiss";
import { useSignOut } from "../hooks/useSignOut";

export interface UserMenuProps {
  user: AuthUser;
}

const ITEM =
  "flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-pill px-3 text-left text-[14px] font-semibold text-text hover:bg-panel2 rtl:text-right";

/** Display name, or the masked phone from `/me` when the account has no name yet. */
export function accountName(user: AuthUser): string {
  return user.display_name?.trim() || user.phone;
}

/**
 * `accountName` as printed: the display name as text, or the masked number in `Mono` when the
 * account has none. `Mono` is a left-to-right isolate: in an Arabic line a bare number would
 * be drawn group by group from the right (`456 123 22 +216`).
 */
export function AccountName({ user, className }: { user: AuthUser; className?: string }) {
  const name = user.display_name?.trim();
  if (name) return <span className={className}>{name}</span>;
  return <Mono className={cn(className, "font-semibold")}>{user.phone}</Mono>;
}

/**
 * Desktop header, signed in: avatar + name button opening a small glass menu with
 * "Mon espace" and "Se déconnecter". WAI-ARIA menu button: `aria-haspopup="menu"`,
 * ArrowDown opens and focuses the first item, arrows / Home / End move, Escape and a press
 * outside close, focus returns to the button.
 */
export function UserMenu({ user }: UserMenuProps) {
  const t = useTranslations("header");
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const name = accountName(user);

  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);
  useDismiss(open, close, rootRef);
  const menu = usePresence(open);

  const { signOut, busy } = useSignOut(close);

  const items = () =>
    Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);

  const focusItem = (index: number) => {
    const list = items();
    if (list.length === 0) return;
    const target = list[((index % list.length) + list.length) % list.length];
    target?.focus();
  };

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      // The menu mounts on the next render: focus once it exists.
      requestAnimationFrame(() => focusItem(event.key === "ArrowDown" ? 0 : -1));
    }
  };

  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const list = items();
    const current = list.indexOf(document.activeElement as HTMLElement);
    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        focusItem(current + 1);
        break;
      case "ArrowUp":
        event.preventDefault();
        focusItem(current - 1);
        break;
      case "Home":
        event.preventDefault();
        focusItem(0);
        break;
      case "End":
        event.preventDefault();
        focusItem(-1);
        break;
      case "Tab":
        // Leaving the menu with the keyboard closes it (focus goes where Tab takes it).
        setOpen(false);
        break;
      default:
    }
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={onTriggerKeyDown}
        data-slot="account-menu-trigger"
        className={cn(
          "flex h-11 cursor-pointer items-center gap-2.5 rounded-md border border-line bg-transparent ps-1.5 pe-3 text-text hover:bg-panel2",
          open && "bg-panel2",
          focusRing,
        )}
      >
        <Avatar name={name} />
        <AccountName user={user} className="max-w-[150px] truncate text-[14px] font-bold" />
        <Icon
          name="chevronDown"
          size={14}
          strokeWidth={2.2}
          className={cn("text-muted transition-transform duration-normal", open && "rotate-180")}
        />
      </button>

      {menu.mounted ? (
        <div
          {...menu.props}
          ref={composeRefs(menuRef, menu.props.ref)}
          id={menuId}
          role="menu"
          aria-label={t("accountMenu")}
          onKeyDown={onMenuKeyDown}
          className="absolute end-0 top-[calc(100%+8px)] z-20 flex min-w-[230px] tl-popover tl-origin-top-end flex-col gap-0.5 rounded-tile border border-line-hi bg-panel p-1.5 shadow-md tl-glass"
        >
          <span className="flex flex-col gap-0.5 px-3 pt-1.5 pb-2">
            <AccountName user={user} className="truncate text-[14px] font-bold text-text" />
            <Mono className="text-[12px] text-muted">{user.phone}</Mono>
          </span>
          <span aria-hidden="true" className="mx-1 mb-1 h-px bg-line2" />
          <Link role="menuitem" href={ROUTES.home} onClick={close} className={ITEM}>
            <Icon name="user" size={16} strokeWidth={2.2} className="text-muted" />
            {t("mySpace")}
          </Link>
          <button
            role="menuitem"
            type="button"
            onClick={() => void signOut()}
            disabled={busy}
            aria-busy={busy || undefined}
            className={cn(ITEM, "disabled:opacity-60")}
          >
            <Icon name="signOut" size={16} strokeWidth={2.2} className="text-muted" />
            {t("signOut")}
          </button>
        </div>
      ) : null}
    </div>
  );
}
