"use client";

import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import { Icon } from "@/components/ui";
import { AppPage } from "@/features/shell";
import { useRouter } from "@/i18n";
import { useMe } from "@/lib/api";
import { RequireAuth } from "@/lib/auth/guard";
import { isTransient, LoadFailure } from "@/lib/load";
import { ROUTES } from "@/lib/routes";

import { listConversations, type ConversationPage, type ConversationRow } from "../api";
import type { Filter } from "../data";
import { withMore } from "../rules";
import { ConversationList } from "./ConversationList";
import { ConversationView } from "./ConversationView";
import styles from "./Messages.module.css";

const LIST_POLL_MS = 30_000;

export function MessagesScreen() {
  const t = useTranslations("messages");
  return (
    <RequireAuth fallback={<AppPage title={t("title")} />}>
      <Messages />
    </RequireAuth>
  );
}

function Messages() {
  const t = useTranslations("messages");
  const params = useSearchParams();
  const router = useRouter();
  const { me } = useMe();
  const isStore = !!me?.verified_store;
  const selected = params.get("c");
  const [filter, setFilter] = useState<Filter>("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState<ConversationPage | null>(null);
  const [tick, setTick] = useState(0);
  const [failure, setFailure] = useState<unknown>(null);

  useEffect(() => {
    const c = new AbortController();
    const timer = window.setTimeout(
      () =>
        listConversations({ filter, q }, c.signal).then(
          (next) => {
            setPage(next);
            setFailure(null);
          },
          (error: unknown) => {
            if (c.signal.aborted) return;
            if (isTransient(error)) setFailure(error);
            else setPage((p) => p ?? { items: [], next_cursor: null, counts: emptyCounts() });
          },
        ),
      q ? 250 : 0,
    );
    return () => {
      window.clearTimeout(timer);
      c.abort();
    };
  }, [filter, q, tick]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") setTick((n) => n + 1);
    }, LIST_POLL_MS);
    return () => window.clearInterval(id);
  }, []);

  const open = useCallback(
    (id: string | null) => router.replace(id ? `${ROUTES.messages}?c=${id}` : ROUTES.messages),
    [router],
  );
  const refreshList = useCallback(() => setTick((n) => n + 1), []);

  const listKey = `${filter}|${q}`;
  const [more, setMore] = useState<{
    key: string;
    items: ConversationRow[];
    cursor: string | null;
  } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const extra = more?.key === listKey ? more : null;
  const cursor = extra ? extra.cursor : (page?.next_cursor ?? null);
  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await listConversations({ filter, q, cursor });
      setMore({
        key: listKey,
        items: [...(extra?.items ?? []), ...next.items],
        cursor: next.next_cursor,
      });
    } catch {
    } finally {
      setLoadingMore(false);
    }
  };

  const items = withMore(page?.items ?? [], extra?.items ?? []);
  if (failure && page === null)
    return (
      <AppPage title={t("title")}>
        <LoadFailure
          error={failure}
          onRetry={() => {
            setFailure(null);
            refreshList();
          }}
        />
      </AppPage>
    );
  const current = selected ?? (items[0]?.id || null);
  const unread = page?.counts.unread ?? 0;
  const todo = page?.counts.todo ?? 0;

  return (
    <AppPage
      title={t("title")}
      titleLead={<Icon name="chat" size={22} className="text-muted" />}
      titleExtra={
        <span className="flex flex-wrap items-center gap-3 max-[640px]:hidden">
          <span
            className={
              unread
                ? "inline-flex h-[26px] items-center rounded-xs border border-line px-2 text-[11.5px] font-bold text-red-text"
                : "inline-flex h-[26px] items-center rounded-xs border border-line px-2 text-[11.5px] font-bold text-green"
            }
          >
            {unread ? t("heads.unread", { n: unread }) : t("heads.allRead")}
          </span>
          {isStore && todo ? (
            <span className="inline-flex h-[26px] items-center rounded-xs border border-line px-2 text-[11.5px] font-bold text-warn-text">
              {t("heads.todo", { n: todo })}
            </span>
          ) : null}
          <span className="text-[13px] text-muted max-[860px]:hidden">{t("sub")}</span>
        </span>
      }
    >
      <div
        className={styles.wrap}
        data-testid="messages"
        data-has-selection={selected ? "true" : "false"}
      >
        <ConversationList
          page={page}
          items={items}
          more={{ hasMore: !!cursor, loading: loadingMore, load: loadMore }}
          filter={filter}
          onFilter={setFilter}
          q={q}
          onQ={setQ}
          isStore={isStore}
          current={current}
          onOpen={open}
        />
        <ConversationView
          key={current ?? "none"}
          id={current}
          isStore={isStore}
          empty={page !== null && items.length === 0 && !q && filter === "all"}
          onBack={() => open(null)}
          onChanged={refreshList}
        />
      </div>
    </AppPage>
  );
}

function emptyCounts(): ConversationPage["counts"] {
  return { all: 0, orders: 0, questions: 0, unread: 0, todo: 0 } as ConversationPage["counts"];
}
