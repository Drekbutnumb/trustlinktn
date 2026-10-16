"use client";

import { useTranslations } from "next-intl";
import { useCallback, useId, useRef, useState, type KeyboardEvent } from "react";

import { usePresence } from "@/components/motion";
import { Icon, useDismiss } from "@/components/ui";
import { useGuide } from "@/features/guide";
import { Link } from "@/i18n";
import { logout } from "@/lib/api";
import { cn, composeRefs, focusRing } from "@/lib/utils";

import { ACCOUNT_ACTIONS, initialOf } from "../data";
import { useTicketWindow } from "../tickets/TicketWindow";

/** What the account button shows: the public nickname and the kind of account. */
export interface AccountInfo {
  /** "@amira" (the public nickname), or the masked phone for an account made before nicknames. */
  nickname: string;
  /**
   * The public nickname itself ("amira"), or null for an account without one: "Profil" then
   * opens Paramètres > Compte (where she picks one), never a path built from a name or a phone.
   */
  handle?: string | null;
  /**
   * storeVerifiedHere: a store born on TrustLinkTN ("Vérifiée sur TrustLinkTN", never plain);
   * storeAccount: a verified store while the menu does not know yet how it was verified.
   */
  kind:
    | "buyer"
    | "storeVerified"
    | "storeVerifiedHere"
    | "storeAccount"
    | "storeUnverified"
    | "staffModerator"
    | "staffAdmin";
  /** A moderator or an admin: the menu also shows "Modération". */
  staff?: boolean;
}

const LABEL = "max-[900px]:hidden";
const ITEM =
  "flex h-[42px] w-full cursor-pointer items-center gap-[11px] rounded-tile border-0 bg-transparent px-[11px] text-start text-[14px] font-semibold text-text transition-[color,box-shadow] duration-normal hover:shadow-[inset_2px_0_0_var(--text)] rtl:hover:shadow-[inset_-2px_0_0_var(--text)]";

/**
 * The account block at the bottom of the left menu (home-desktop `.hm-acct`): the red round
 * initial, the nickname, the kind of account; it opens a small menu upward (Paramètres,
 * Se déconnecter). WAI-ARIA menu button: arrows move, Escape or a press outside close, the
 * focus goes back to the button.
 */
export function AccountButton({ account }: { account: AccountInfo }) {
  const t = useTranslations("shell.account");
  const tg = useTranslations("guide");
  const guide = useGuide();
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const close = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
  }, []);
  useDismiss(open, close, rootRef);
  const menu = usePresence(open);

  const { openTicket } = useTicketWindow();
  const signOut = async () => {
    setBusy(true);
    try {
      await logout();
    } catch {
      // The local session is gone either way (the helper clears it).
    } finally {
      setBusy(false);
      setOpen(false);
    }
  };

  const items = () =>
    Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
  const focusItem = (index: number) => {
    const list = items();
    if (list.length === 0) return;
    list[((index % list.length) + list.length) % list.length]?.focus();
  };

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      requestAnimationFrame(() => focusItem(event.key === "ArrowDown" ? 0 : -1));
    }
  };
  const onMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const list = items();
    const current = list.indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusItem(current + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusItem(current - 1);
    } else if (event.key === "Home") {
      event.preventDefault();
      focusItem(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusItem(-1);
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div ref={rootRef} className="relative mt-3">
      {menu.mounted ? (
        <div
          {...menu.props}
          ref={composeRefs(menuRef, menu.props.ref)}
          id={menuId}
          role="menu"
          aria-label={t("menu")}
          onKeyDown={onMenuKeyDown}
          className="absolute start-0 bottom-[62px] z-50 box-border w-full tl-popover tl-origin-bottom-start rounded-t-lg border border-b-0 border-line-hi bg-bg px-1.5 pt-1.5 pb-1 max-[900px]:bottom-[70px] max-[900px]:w-[236px] max-[900px]:rounded-lg max-[900px]:border-b"
        >
          {ACCOUNT_ACTIONS.map((action, i) => {
            const last = i === ACCOUNT_ACTIONS.length - 1;
            const content = (
              <>
                <Icon name={action.icon} size={16} strokeWidth={2.1} />
                <span className="flex-1">{action.id === "guide" ? tg("menu") : t(action.id)}</span>
              </>
            );
            const look = cn(
              ITEM,
              last && "mt-1 rounded-t-none rounded-b-[11px] border-t border-line2 text-muted",
            );
            return action.href ? (
              <Link
                key={action.id}
                role="menuitem"
                href={action.href}
                onClick={() => setOpen(false)}
                className={look}
              >
                {content}
              </Link>
            ) : (
              <button
                key={action.id}
                role="menuitem"
                type="button"
                onClick={() => {
                  if (action.id === "moderator") {
                    setOpen(false);
                    openTicket();
                  } else if (action.id === "guide") {
                    setOpen(false);
                    guide.open();
                  } else void signOut();
                }}
                disabled={busy}
                data-testid={action.id === "guide" ? "account-guide" : undefined}
                aria-busy={busy || undefined}
                className={cn(look, "disabled:opacity-60")}
              >
                {content}
              </button>
            );
          })}
        </div>
      ) : null}
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={t("button", { name: account.nickname })}
        onClick={() => setOpen((value) => !value)}
        onKeyDown={onTriggerKeyDown}
        data-slot="account-button"
        className={cn(
          "flex h-[62px] w-full cursor-pointer items-center gap-3 border border-line-hi px-2.5 text-start text-text transition-[border-color,box-shadow] duration-normal",
          open
            ? "rounded-b-lg border-t-0 bg-bg max-[900px]:rounded-lg max-[900px]:border-t"
            : "rounded-lg bg-transparent hover:border-text hover:shadow-[0_0_22px_-9px_color-mix(in_srgb,var(--text)_60%,transparent)]",
          focusRing,
        )}
      >
        <span
          aria-hidden="true"
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-[linear-gradient(135deg,var(--red),color-mix(in_srgb,var(--red)_53%,black))] font-display text-[16px] font-bold text-on-red"
        >
          {initialOf(account.nickname) || <Icon name="user" size={18} strokeWidth={2.2} />}
        </span>
        <span className={cn("flex min-w-0 flex-1 flex-col gap-px", LABEL)}>
          {/* "@amira" keeps its order in Arabic; the line keeps the menu's alignment */}
          <span className="truncate text-[14.5px] font-bold">
            <bdi>{account.nickname}</bdi>
          </span>
          <span className="truncate text-[12.5px] text-muted">{t(account.kind)}</span>
        </span>
        <Icon
          name="chevronUpDown"
          size={20}
          strokeWidth={2.2}
          className={cn("shrink-0 text-muted", LABEL)}
        />
      </button>
    </div>
  );
}
