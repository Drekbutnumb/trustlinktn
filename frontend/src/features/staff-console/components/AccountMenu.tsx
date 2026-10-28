"use client";

import { useTranslations } from "next-intl";
import { useCallback, useId, useRef, useState, type KeyboardEvent } from "react";

import { Led } from "@/components/brand";
import { usePresence } from "@/components/motion";
import { Icon, useDismiss } from "@/components/ui";
import { Link, useRouter } from "@/i18n";
import { logout } from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import { cn, composeRefs, focusRing } from "@/lib/utils";

import { ACCOUNT_MENU, type StaffAccess, type StaffRank } from "../console-data";
import { Avatar } from "./RankPlate";

const ITEM =
  "flex h-[40px] w-full cursor-pointer items-center gap-[10px] rounded-md border-0 bg-transparent px-[10px] text-start text-[13.5px] font-semibold text-text no-underline transition-[color,background-color] duration-fast hover:bg-panel2";

export function AccountMenu({
  name,
  rank,
  access,
}: {
  name: string;
  rank: StaffRank;
  access: StaffAccess | null;
}) {
  const t = useTranslations("staffConsole");
  const router = useRouter();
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
  const layer = usePresence(open);

  const signOut = async () => {
    setBusy(true);
    try {
      await logout();
    } catch {
    } finally {
      setBusy(false);
      setOpen(false);
      router.replace(ROUTES.consoleSignIn);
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
    const current = items().indexOf(document.activeElement as HTMLElement);
    if (event.key === "ArrowDown") {
      event.preventDefault();
      focusItem(current + 1);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      focusItem(current - 1);
    } else if (event.key === "Tab") setOpen(false);
  };

  const rankLabel = t(`rank.${rank}`);
  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={t("account.button", { name })}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={onTriggerKeyDown}
        className={cn(
          "flex h-10 cursor-pointer items-center gap-2.5 rounded-lg border border-line bg-panel ps-1.5 pe-2.5 text-start text-text transition-[border-color,background-color] duration-normal hover:border-line-hi aria-expanded:border-line-hi aria-expanded:bg-panel2",
          focusRing,
        )}
        data-testid="console-account"
      >
        <Avatar name={name} rank={rank} size={28} />
        <span className="flex min-w-0 flex-col leading-tight max-[900px]:hidden">
          <span className="max-w-[160px] truncate text-[13px] font-bold">
            <bdi>{name}</bdi>
          </span>
          <span
            className={cn(
              "font-mono text-[9.5px] font-bold tracking-[0.12em] uppercase rtl:tracking-normal",
              rank === "admin" ? "text-red-text" : "text-muted",
            )}
          >
            {rankLabel}
          </span>
        </span>
        <Icon name="chevronDown" size={14} className="shrink-0 text-muted max-[900px]:hidden" />
      </button>
      {layer.mounted ? (
        <div
          {...layer.props}
          ref={composeRefs(menuRef, layer.props.ref)}
          id={menuId}
          role="menu"
          aria-label={t("account.menu")}
          onKeyDown={onMenuKeyDown}
          className="absolute end-0 top-[calc(100%+8px)] z-50 box-border w-[260px] tl-popover rounded-lg border border-line-hi bg-paper p-1.5 shadow-lg tl-origin-top-end"
          data-testid="console-account-menu"
        >
          <div className="mb-1 flex flex-col gap-0.5 border-b border-line2 px-2.5 pt-1.5 pb-2.5">
            <span className="truncate text-[13px] font-bold">
              <bdi>{name}</bdi>
            </span>
            <span className="truncate text-[12px] text-muted">{rankLabel}</span>
            {access ? (
              <span className="mt-1 flex items-center gap-1.5 text-[11.5px] text-muted">
                <Led on={access.email_code_on} size={6} />
                {t("plate.code")} · {access.email_code_on ? t("plate.codeOn") : t("plate.codeOff")}
              </span>
            ) : null}
          </div>
          {ACCOUNT_MENU.map((item) =>
            item.href ? (
              <Link
                key={item.id}
                role="menuitem"
                href={item.href}
                onClick={() => setOpen(false)}
                className={ITEM}
                data-testid={`console-menu-${item.id}`}
              >
                <Icon name={item.icon} size={15} strokeWidth={2.1} />
                <span className="flex-1">{t(`account.${item.id}`)}</span>
              </Link>
            ) : (
              <button
                key={item.id}
                role="menuitem"
                type="button"
                onClick={() => void signOut()}
                disabled={busy}
                aria-busy={busy || undefined}
                className={cn(ITEM, "text-muted disabled:opacity-60")}
                data-testid={`console-menu-${item.id}`}
              >
                <Icon name={item.icon} size={15} strokeWidth={2.1} />
                <span className="flex-1">{t(`account.${item.id}`)}</span>
              </button>
            ),
          )}
        </div>
      ) : null}
    </div>
  );
}
