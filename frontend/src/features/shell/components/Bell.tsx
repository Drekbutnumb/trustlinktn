"use client";

import { useFormatter, useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";

import { Icon, Spinner, useDismiss } from "@/components/ui";
import { Link } from "@/i18n";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type AppNotification,
} from "@/lib/api";
import { ROUTES } from "@/lib/routes";
import { cn, focusRing } from "@/lib/utils";

import { groupByDay, viewOf, type NotificationView } from "../notifications";

export interface BellProps {
  /** Unread notifications (from the counters); the red number on the bell. */
  unread: number;
  /** A number changed here (read one, read all): the frame reloads its counters. */
  onChanged: () => void;
}

/** How many notifications the popover shows (the full list is "Voir toutes les notifications"). */
const POPOVER_LIMIT = 8;

type ListState =
  { status: "loading" } | { status: "error" } | { status: "ready"; items: NotificationView[] };

/**
 * The bell and its popover (home-desktop: the glass panel under the bell, groups "AUJOURD'HUI" /
 * "HIER", one line per notification, an unread red dot, "Tout marquer comme lu", "Voir toutes
 * les notifications"). The list loads when the popover opens; a click outside or Escape closes it.
 */
export function Bell({ unread, onChanged }: BellProps) {
  const t = useTranslations("shell.bell");
  const format = useFormatter();
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [list, setList] = useState<ListState>({ status: "loading" });

  const request = useRef<AbortController | null>(null);

  const close = useCallback(() => {
    request.current?.abort();
    setOpen(false);
  }, []);
  useDismiss(open, close, rootRef);
  useEffect(() => () => request.current?.abort(), []);

  // The list loads when the popover opens (each time: notifications arrive meanwhile).
  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setList({ status: "loading" });
    try {
      const page = await listNotifications(POPOVER_LIMIT, { signal: controller.signal });
      setList({ status: "ready", items: page.items.map((n: AppNotification) => viewOf(n)) });
    } catch {
      if (!controller.signal.aborted) setList({ status: "error" });
    }
  }, []);

  const toggle = () => {
    if (open) {
      close();
      return;
    }
    setOpen(true);
    void load();
  };

  const readOne = async (item: NotificationView) => {
    close();
    if (item.read) return;
    try {
      await markNotificationRead(item.id);
      onChanged();
    } catch {
      // Stays unread; nothing to show for that.
    }
  };

  const readAll = async () => {
    try {
      await markAllNotificationsRead();
      setList((state) =>
        state.status === "ready"
          ? { status: "ready", items: state.items.map((n) => ({ ...n, read: true })) }
          : state,
      );
      onChanged();
    } catch {
      // The red dots stay: the reader can try again.
    }
  };

  const label = unread > 0 ? t("labelUnread", { count: unread }) : t("label");
  const now = new Date();

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        onClick={toggle}
        className={cn(
          "relative flex size-10 cursor-pointer items-center justify-center rounded-md border border-line text-text transition-[background-color,box-shadow] duration-fast",
          open
            ? "bg-panel2 shadow-[0_0_0_2px_color-mix(in_srgb,var(--red)_50%,transparent)]"
            : "bg-panel hover:bg-panel2",
          focusRing,
        )}
      >
        <Icon name="bell" size={19} strokeWidth={2.2} />
        {unread > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -top-1.5 -right-1.5 flex h-[19px] min-w-[19px] items-center justify-center rounded-full border-2 border-bg bg-red px-[5px] text-[11px] font-bold text-on-red rtl:right-auto rtl:-left-1.5"
          >
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label={t("title")}
          className="absolute end-0 top-[54px] z-30 w-[380px] max-w-[calc(100vw-24px)] tl-up rounded-lg border border-line-hi bg-panel shadow-lg tl-glass"
        >
          <span
            aria-hidden="true"
            className="absolute end-3.5 -top-[7px] size-3 rotate-45 border-s border-t border-line-hi bg-panel"
          />
          <div className="flex items-center justify-between gap-3 px-4 pt-3.5 pb-2.5">
            <strong className="font-display text-[16px]">{t("title")}</strong>
            {list.status === "ready" && list.items.some((n) => !n.read) ? (
              <button
                type="button"
                onClick={() => void readAll()}
                className={cn(
                  "cursor-pointer rounded-xs text-[13px] font-semibold text-muted hover:text-text",
                  focusRing,
                )}
              >
                {t("markAll")}
              </button>
            ) : null}
          </div>

          {list.status === "loading" ? (
            <div className="flex justify-center border-t border-line2 py-6">
              <Spinner size={20} aria-label={t("title")} className="text-muted" />
            </div>
          ) : list.status === "error" ? (
            <div className="flex flex-col items-start gap-2 border-t border-line2 px-4 py-4 text-[13.5px] text-muted">
              <span>{t("error")}</span>
              <button
                type="button"
                onClick={() => void load()}
                className={cn("cursor-pointer font-semibold text-text underline", focusRing)}
              >
                {t("retry")}
              </button>
            </div>
          ) : list.items.length === 0 ? (
            <p className="m-0 border-t border-line2 px-4 py-5 text-[13.5px] text-muted">
              {t("empty")}
            </p>
          ) : (
            groupByDay(list.items, now).map(({ group, items }) => (
              <div key={group}>
                <div className="border-t border-line2 px-4 pt-2 pb-1 font-mono text-[10.5px] font-semibold tracking-[0.12em] text-faint">
                  {t(`groups.${group}`)}
                </div>
                {items.map((item) => (
                  <NotificationRow
                    key={item.id}
                    item={item}
                    when={format.relativeTime(item.createdAt, now)}
                    unreadLabel={t("unread")}
                    onOpen={() => void readOne(item)}
                  />
                ))}
              </div>
            ))
          )}

          <Link
            href={ROUTES.notifications}
            onClick={close}
            className={cn(
              "flex justify-center rounded-b-lg border-t border-line2 p-3 text-[13.5px] font-bold hover:bg-panel2",
              focusRing,
            )}
          >
            {t("seeAll")}
          </Link>
        </div>
      ) : null}
    </div>
  );
}

interface NotificationRowProps {
  item: NotificationView;
  when: string;
  unreadLabel: string;
  onOpen: () => void;
}

function NotificationRow({ item, when, unreadLabel, onOpen }: NotificationRowProps) {
  const t = useTranslations("shell.notifications");
  const body = (
    <>
      <span
        aria-hidden="true"
        className="flex size-[34px] shrink-0 items-center justify-center rounded-md border border-line2 bg-input text-muted"
      >
        <Icon name={item.icon} size={16} strokeWidth={2.2} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span
          className={cn(
            "text-[13.5px] leading-[1.4]",
            item.read ? "font-medium text-muted" : "font-semibold text-text",
          )}
        >
          {t(item.key)}
        </span>
        <span className="font-mono text-[11.5px] text-faint">{when}</span>
      </span>
      {item.read ? null : (
        <span role="img" aria-label={unreadLabel} className="size-2 shrink-0 rounded-full bg-red" />
      )}
    </>
  );
  const row = "flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-start hover:bg-panel2";
  return item.href ? (
    <Link href={item.href} onClick={onOpen} className={cn(row, focusRing)}>
      {body}
    </Link>
  ) : (
    <button type="button" onClick={onOpen} className={cn(row, "cursor-pointer", focusRing)}>
      {body}
    </button>
  );
}
