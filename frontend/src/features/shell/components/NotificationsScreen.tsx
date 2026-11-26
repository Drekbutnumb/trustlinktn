"use client";

import { useTranslations } from "next-intl";
import { useCallback, useMemo, useState } from "react";

import { Button, EmptyState, Icon, LoadMore, Spinner, useCursorPagination } from "@/components/ui";
import { Link, useFormatter } from "@/i18n";
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type AppNotification,
} from "@/lib/api";
import { RequireAuth } from "@/lib/auth/guard";
import { settingsHref } from "@/lib/routes";

import { groupByDate, viewOf, type NotificationView } from "../notifications";
import { useFrame } from "./AppFrame";
import { AppPage } from "./AppPage";
import { NotificationRow } from "./NotificationRow";

const PAGE_SIZE = 30;

const KICKER = "m-0 font-mono text-[11.5px] font-bold tracking-[0.12em] text-text uppercase tl-kick";

export function NotificationsScreen() {
  const t = useTranslations("shell.notificationsPage");
  return (
    <RequireAuth fallback={<AppPage title={t("title")} narrow />}>
      <Notifications />
    </RequireAuth>
  );
}

function Notifications() {
  const t = useTranslations("shell.notificationsPage");
  const groupsWord = useTranslations("shell.bell.groups");
  const format = useFormatter();
  const frame = useFrame();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const fetchPage = useCallback(async (cursor: string | null, signal: AbortSignal) => {
    const page = await listNotifications(PAGE_SIZE, { cursor: cursor ?? undefined, signal });
    return { items: page.items, next_cursor: page.next_cursor };
  }, []);
  const list = useCursorPagination<AppNotification>(fetchPage);

  const now = useMemo(() => new Date(), []);
  const views = useMemo(() => list.items.map((n) => viewOf(n)), [list.items]);
  const groups = useMemo(() => groupByDate(views, now), [views, now]);
  const unread = frame.counters?.notifications_unread ?? views.filter((n) => !n.read).length;

  const readOne = async (item: NotificationView) => {
    if (item.read) return;
    list.setItems((items) => items.map((n) => (n.id === item.id ? { ...n, read: true } : n)));
    try {
      await markNotificationRead(item.id);
      frame.reloadCounters();
    } catch {}
  };

  const readAll = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await markAllNotificationsRead();
      list.setItems((items) => items.map((n) => ({ ...n, read: true })));
      frame.reloadCounters();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const dayLabel = (group: (typeof groups)[number]) =>
    group.group === "earlier"
      ? format.dateTime(group.items[0]!.createdAt, {
          weekday: "long",
          day: "numeric",
          month: "long",
        })
      : groupsWord(group.group);

  const whenOf = (item: NotificationView, group: (typeof groups)[number]) =>
    group.group === "today"
      ? format.relativeTime(item.createdAt, now)
      : format.dateTime(item.createdAt, { hour: "2-digit", minute: "2-digit" });

  return (
    <AppPage title={t("title")} narrow>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="m-0 text-[14px] text-muted" aria-live="polite">
          {unread > 0 ? t("unread", { count: unread }) : t("allRead")}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {list.status === "ready" && views.some((n) => !n.read) ? (
            <Button variant="subtle" size="sm" loading={busy} onClick={() => void readAll()}>
              <Icon name="check" size={14} strokeWidth={2.4} />
              {t("markAll")}
            </Button>
          ) : null}
          <Button asChild variant="ghost" size="sm">
            <Link href={settingsHref("notifications")}>
              <Icon name="sliders" size={14} strokeWidth={2.2} />
              {t("choose")}
            </Link>
          </Button>
        </div>
      </div>
      {failed ? (
        <p role="alert" className="m-0 mt-2 text-[13px] text-red-text">
          {t("markAllError")}
        </p>
      ) : null}

      <div className="mt-6 flex flex-col gap-6" data-testid="notifications-page">
        {list.status === "idle" || list.status === "loading" ? (
          <div className="flex justify-center py-10">
            <Spinner size={22} aria-label={t("loading")} className="text-muted" />
          </div>
        ) : list.status === "error" ? (
          <EmptyState
            align="start"
            title={t("error")}
            action={
              <Button variant="outline" size="sm" onClick={() => void list.reload()}>
                {t("retry")}
              </Button>
            }
          />
        ) : groups.length === 0 ? (
          <EmptyState
            icon={<Icon name="bell" size={20} />}
            title={t("empty")}
            text={t("emptyText")}
          />
        ) : (
          groups.map((group) => (
            <section key={group.day} aria-labelledby={`notifications-${group.day}`}>
              <h2 id={`notifications-${group.day}`} className={KICKER}>
                {dayLabel(group)}
              </h2>
              <ul className="m-0 mt-2 list-none overflow-hidden rounded-lg border border-line bg-panel p-0">
                {group.items.map((item) => (
                  <li key={item.id} className="border-t border-line2 first:border-t-0">
                    <NotificationRow
                      item={item}
                      size="page"
                      when={whenOf(item, group)}
                      unreadLabel={t("unreadOne")}
                      onOpen={() => void readOne(item)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
        <LoadMore
          pagination={list}
          label={t("more")}
          loadingLabel={t("loading")}
          endLabel={groups.length > 0 ? t("end") : undefined}
          errorLabel={t("moreError")}
          retryLabel={t("retry")}
        />
      </div>
    </AppPage>
  );
}
