"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Button } from "@/components/ui";
import { DashboardFrame } from "@/features/shell";
import { Link } from "@/i18n";
import { ApiError } from "@/lib/api";
import { formatDinars } from "@/lib/money";
import { orderHref, ROUTES } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  answerInbox,
  draftInbox,
  getGlance,
  getInbox,
  getInboxThread,
  type Inbox,
  type InboxThread,
} from "../api";
import { INBOX_FILTERS, type InboxFilter } from "../data";
import { StoreGate } from "./StoreGate";

/**
 * "Ma boutique › Messages" (drawing dashboard-desktop, tab inbox; build map DSH-3): one inbox for
 * what waits for the store: order messages (private), questions and comments on its products and
 * its reviews (public answers). The list, the open thread with its answer box and a proposed
 * answer (never sent by itself), the context on the right. The Messages page stays the place of
 * every conversation.
 */
export function InboxScreen() {
  return (
    <StoreGate>
      <DashboardFrame tab="inbox">
        <InboxTab />
      </DashboardFrame>
    </StoreGate>
  );
}

function InboxTab() {
  const t = useTranslations("dashboard.inbox");
  const tm = useTranslations("dashboard.paging");
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [round, setRound] = useState(0);
  const [reply, setReply] = useState<number | null>(null);
  useEffect(() => {
    const c = new AbortController();
    getInbox({ filter }, c.signal).then(
      (r) => {
        setInbox(r);
        setOpen((k) => (k && r.items.some((i) => i.key === k) ? k : (r.items[0]?.key ?? null)));
      },
      () =>
        setInbox({
          counts: { all: 0, todo: 0, order: 0, question: 0, review: 0 },
          items: [],
          next_cursor: null,
        }),
    );
    return () => c.abort();
  }, [filter, round]);
  useEffect(() => {
    const c = new AbortController();
    getGlance(c.signal).then(
      (g) => setReply((g as { reply_hours?: number | null }).reply_hours ?? null),
      () => undefined,
    );
    return () => c.abort();
  }, []);
  const items = inbox?.items ?? [];
  // "Voir plus": the next page of the same filter, under the first one
  const more = async () => {
    if (!inbox?.next_cursor) return;
    const next = await getInbox({ filter, cursor: inbox.next_cursor }).catch(() => null);
    if (next)
      setInbox((now) =>
        now
          ? {
              ...now,
              items: [
                ...now.items,
                ...next.items.filter((x) => !now.items.some((y) => y.key === x.key)),
              ],
              next_cursor: next.next_cursor,
            }
          : next,
      );
  };
  return (
    <div className="flex flex-col gap-3" data-testid="store-inbox">
      <div className="flex flex-wrap items-center gap-2">
        {INBOX_FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              "h-8 rounded-full border px-3 text-[12.5px] font-bold",
              filter === f ? "border-text bg-text text-bg" : "border-line bg-transparent text-text",
            )}
            data-testid={`inbox-filter-${f}`}
          >
            {t(`filters.${f}`)}{" "}
            <span className="font-mono text-[11px] font-medium opacity-75">
              {inbox?.counts?.[f] ?? ""}
            </span>
          </button>
        ))}
        <span className="flex-1" />
        <Link href={ROUTES.messages} className="text-[13.5px] font-bold text-text">
          {t("allMessages")}
        </Link>
        {reply != null ? (
          <span className="text-[12.5px] text-muted">
            {t.rich("replyTime", {
              h: Math.max(1, Math.round(reply)),
              strong: (c) => <strong className="text-text">{c}</strong>,
            })}
          </span>
        ) : null}
      </div>
      <div className="grid min-h-[600px] grid-cols-[296px_minmax(0,1fr)_256px] overflow-hidden rounded-xl border border-line bg-panel max-[1100px]:grid-cols-[260px_minmax(0,1fr)] max-[760px]:grid-cols-1">
        <ul className="m-0 list-none border-e border-line2 p-0" data-testid="inbox-list">
          {inbox && items.length === 0 ? (
            <li className="px-4 py-8 text-center text-[13px] text-muted">{t("empty")}</li>
          ) : null}
          {items.map((it) => (
            <li key={it.key}>
              <button
                type="button"
                aria-current={open === it.key ? "true" : undefined}
                onClick={() => setOpen(it.key)}
                className={cn(
                  "flex w-full items-start gap-2.5 border-0 border-b border-line2 bg-transparent px-3.5 py-3 text-start text-text",
                  open === it.key ? "bg-panel2" : "hover:bg-panel2/60",
                  !it.waiting && "opacity-60",
                )}
                data-testid="inbox-item"
              >
                <span className="grid size-8 shrink-0 place-items-center rounded-full border border-line font-mono text-[11px] font-bold">
                  {(it.who ?? "·").replace(/^@/, "").slice(0, 1).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <strong className="truncate text-[13px]">
                      {it.who ? `@${it.who}` : t("someone")}
                    </strong>
                    {it.waiting && open !== it.key ? (
                      <span
                        role="img"
                        aria-label={t("unread")}
                        className="size-[7px] shrink-0 rounded-full bg-red"
                      />
                    ) : null}
                    <span className="flex-1" />
                    <When at={it.at} />
                  </span>
                  <span className="mt-px block truncate font-mono text-[10px] tracking-[0.08em] text-faint uppercase">
                    {t(`kinds.${it.kind}`)}
                    {it.refs.order_reference ? ` · ${it.refs.order_reference}` : ""}
                    {it.refs.product_name ? ` · ${it.refs.product_name}` : ""}
                  </span>
                  <span className="mt-0.5 line-clamp-2 text-[12.5px] leading-snug text-muted">
                    {it.excerpt}
                  </span>
                  <span
                    className={cn(
                      "mt-1 block text-[11px] font-semibold",
                      it.waiting ? "text-warn-text" : "text-faint",
                    )}
                  >
                    {it.waiting ? t("waiting") : t("answered")}
                  </span>
                </span>
              </button>
            </li>
          ))}
          {inbox?.next_cursor ? (
            <li className="flex justify-center p-3">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void more()}
                data-testid="inbox-more"
              >
                {tm("more")}
              </Button>
            </li>
          ) : null}
        </ul>
        {open ? (
          <Thread key={open} itemKey={open} onAnswered={() => setRound((n) => n + 1)} />
        ) : (
          <div className="grid place-items-center p-8 text-[13px] text-muted">{t("pick")}</div>
        )}
      </div>
    </div>
  );
}

function When({ at }: { at: string }) {
  const format = useFormatter();
  const [now] = useState(() => Date.now());
  return (
    <span className="font-mono text-[10.5px] whitespace-nowrap text-faint">
      {format.relativeTime(new Date(at), now)}
    </span>
  );
}

/** The open thread, its answer box with a proposed answer, and the context column. */
function Thread({ itemKey, onAnswered }: { itemKey: string; onAnswered: () => void }) {
  const t = useTranslations("dashboard.inbox");
  const errors = useTranslations("errors.codes");
  const locale = useLocale();
  const format = useFormatter();
  const [thread, setThread] = useState<InboxThread | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const load = useCallback(
    (signal?: AbortSignal) =>
      getInboxThread(itemKey, signal).then(setThread, () => setThread(null)),
    [itemKey],
  );
  useEffect(() => {
    const c = new AbortController();
    void load(c.signal);
    return () => c.abort();
  }, [load]);
  if (!thread)
    return (
      <div className="col-span-2 grid place-items-center p-8 text-[13px] text-muted max-[1100px]:col-span-1">
        …
      </div>
    );
  const send = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setNote(null);
    try {
      setThread(await answerInbox(itemKey, text.trim()));
      setText("");
      onAnswered();
    } catch (e) {
      setNote(
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("failed"),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <section className="flex min-w-0 flex-col" data-testid="inbox-thread">
        <div className="border-b border-line2 px-4 py-3">
          <p className="m-0 truncate text-[14.5px] font-bold">
            {thread.title ?? t(`kinds.${thread.kind}`)}
          </p>
          <p className="m-0 text-[12.5px] text-muted">
            {thread.public ? t("publicSub") : t("privateSub")}
          </p>
        </div>
        <ol className="m-0 flex flex-1 list-none flex-col gap-2 p-4">
          {thread.messages.map((m, i) => (
            <li
              key={i}
              className={cn(
                "max-w-[82%] rounded-lg px-3 py-2 text-[13.5px] leading-normal",
                m.mine ? "self-end bg-panel2" : "self-start border border-line bg-input",
              )}
            >
              <span className="flex items-baseline gap-2">
                <strong className={cn("text-[12px]", m.mine ? "text-text" : "text-red-text")}>
                  {m.mine ? t("you") : m.who ? `@${m.who}` : t("someone")}
                </strong>
                <span className="font-mono text-[10px] text-faint">
                  {format.dateTime(new Date(m.at), {
                    day: "2-digit",
                    month: "2-digit",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </span>
              </span>
              <span className="mt-0.5 block [overflow-wrap:anywhere]">{m.text}</span>
            </li>
          ))}
        </ol>
        <div className="border-t border-line2 p-3">
          {!thread.canAnswer ? (
            <p className="m-0 mb-2 text-[12.5px] text-muted" data-testid="inbox-closed">
              {t("closed")}
            </p>
          ) : null}
          <textarea
            rows={3}
            disabled={!thread.canAnswer}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={thread.public ? t("publicPh") : t("privatePh")}
            aria-label={t("answerAria")}
            className="w-full rounded-md border border-line bg-input px-3 py-2 text-[13.5px] text-text"
            data-testid="inbox-answer"
          />
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              disabled={busy || !text.trim() || !thread.canAnswer}
              onClick={() => void send()}
            >
              {thread.public ? t("sendPublic") : t("send")}
            </Button>
            <Button
              size="sm"
              variant="secondary"
              disabled={busy}
              onClick={async () => {
                const d = await draftInbox(itemKey).catch(() => null);
                if (d?.text) setText(d.text);
                else setNote(t("noDraft"));
              }}
              data-testid="inbox-draft"
            >
              {t("draft")}
            </Button>
            <span className="text-[11.5px] text-faint">{t("draftNote")}</span>
            {note ? <span className="text-[12px] text-red-text">{note}</span> : null}
          </div>
        </div>
      </section>
      <aside
        className="border-s border-line2 p-4 max-[1100px]:hidden"
        aria-label={t("contextAria")}
      >
        {thread.product ? (
          <div className="flex flex-col gap-2">
            <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {t("productK")}
            </p>
            <span className="relative block aspect-square overflow-hidden rounded-lg border border-line">
              <ProductPhoto
                url={thread.product.photo_url ?? null}
                seed={thread.product.id}
                category={null}
              />
            </span>
            <strong className="text-[13.5px]">{thread.product.name}</strong>
            {thread.product.price ? (
              <PriceTag amount={formatDinars(thread.product.price, locale)} unit="DT" size="sm" />
            ) : null}
          </div>
        ) : null}
        {thread.order ? (
          <div className="mt-4 flex flex-col gap-1 text-[13px]">
            <p className="m-0 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              {t("orderK")}
            </p>
            <Link
              href={`${orderHref(thread.order.id)}?as=store`}
              className="font-mono font-bold text-text"
            >
              {thread.order.reference}
            </Link>
            <span className="text-muted">
              {typeof thread.order.status_name === "string"
                ? thread.order.status_name
                : (thread.order.status_name?.[locale] ?? thread.order.status)}{" "}
              · {formatDinars(thread.order.total, locale)} DT
            </span>
          </div>
        ) : null}
      </aside>
    </>
  );
}
