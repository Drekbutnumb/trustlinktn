"use client";

import { useFormatter, useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { PriceTag, ProductPhoto } from "@/components/brand";
import { Icon, LoadMore } from "@/components/ui";
import { ProofsLink } from "@/features/proofs";
import { AppPage } from "@/features/shell";
import { Link } from "@/i18n";
import { ApiError } from "@/lib/api";
import { RequireAuth } from "@/lib/auth/guard";
import { formatDinars } from "@/lib/money";
import { orderHref } from "@/lib/routes";
import { cn } from "@/lib/utils";

import {
  confirmMine,
  listMine,
  mySummary,
  received,
  type MyOrderRow,
  type MySummary,
} from "../api";
import { LIST_TABS, ORDERS_PAGE, type ListTab } from "../data";
import { groupOf, owes, sentenceOf, type Group } from "../rules";
import { DayStub, RouteLine } from "./parts";

const TABS = Object.keys(LIST_TABS) as ListTab[];
const GROUPS: readonly Group[] = ["toYou", "waiting", "onTheWay", "done"];

/**
 * "Mes commandes" (docs/design/orders-desktop.dc.html, view list; build map ORD-7): five facts, tabs,
 * the orders grouped (à vous, en attente, en route, terminées) as parcel labels: one plain
 * sentence, the route
 * line, the day, the amount for the delivery person; a red button only when something waits. The
 * facts and the counts are the API's (`/me/orders/summary`), the tab and the search are asked of
 * the API, "Voir plus" reads the older orders.
 */
export function OrdersScreen() {
  const t = useTranslations("orders");
  return (
    <RequireAuth fallback={<AppPage title={t("title")} narrow />}>
      <Orders />
    </RequireAuth>
  );
}

function Orders() {
  const t = useTranslations("orders");
  const locale = useLocale();
  const [tab, setTab] = useState<ListTab>("all");
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [round, setRound] = useState(0);
  const key = `${tab}|${q}|${round}`;
  const [list, setList] = useState<{ key: string; rows: MyOrderRow[]; more: boolean } | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [summary, setSummary] = useState<MySummary | null>(null);

  // the search follows what is typed, after a short pause
  useEffect(() => {
    const timer = window.setTimeout(() => setQ(typed.trim()), 250);
    return () => window.clearTimeout(timer);
  }, [typed]);

  useEffect(() => {
    const c = new AbortController();
    listMine({ tab: LIST_TABS[tab], q, limit: ORDERS_PAGE }, c.signal).then(
      (rows) => setList({ key, rows, more: rows.length === ORDERS_PAGE }),
      () => {
        if (!c.signal.aborted) setList((l) => l ?? { key, rows: [], more: false });
      },
    );
    return () => c.abort();
  }, [tab, q, key]);

  useEffect(() => {
    const c = new AbortController();
    mySummary(c.signal).then(setSummary, () => undefined);
    return () => c.abort();
  }, [round]);

  const rows = list?.rows ?? null;
  const loadMore = async () => {
    const last = list?.rows[list.rows.length - 1];
    if (!list || !last || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await listMine({
        tab: LIST_TABS[tab],
        q,
        before: last.created_at,
        limit: ORDERS_PAGE,
      });
      setList((l) =>
        l && l.key === list.key
          ? {
              key: l.key,
              rows: [...l.rows, ...next.filter((n) => !l.rows.some((r) => r.id === n.id))],
              more: next.length === ORDERS_PAGE,
            }
          : l,
      );
    } catch {
      // the button stays: one more click tries again
    } finally {
      setLoadingMore(false);
    }
  };

  const like = (o: MyOrderRow) => ({
    status: o.status,
    received: o.buyer_answer === "received",
    nextAction: o.next_action ?? null,
  });
  const count = (k: ListTab): number | null => (summary ? summary[LIST_TABS[k]] : null);
  // on the "Toutes" tab the orders are grouped; a group's tab shows its own orders only
  const sections = (rows ?? []).length
    ? tab === "all"
      ? GROUPS.map((g) => [g, (rows ?? []).filter((o) => groupOf(like(o)) === g)] as const)
      : [[tab as Group, rows ?? []] as const]
    : [];

  return (
    <AppPage title={t("title")} titleExtra={<ProofsLink />}>
      <div className="flex flex-col gap-4" data-testid="orders">
        <dl
          className="m-0 grid grid-cols-5 overflow-hidden rounded-xl border border-line bg-panel max-[960px]:grid-cols-3 max-[560px]:grid-cols-2"
          data-testid="orders-facts"
        >
          {(
            [
              ["toYou", summary?.to_do ?? "—"],
              ["waiting", summary?.waiting ?? "—"],
              ["onTheWay", summary?.on_the_way ?? "—"],
              [
                "cash",
                summary ? `${formatDinars(summary.to_pay_on_delivery, locale)} ${t("dt")}` : "—",
              ],
              ["done", summary?.done ?? "—"],
            ] as const
          ).map(([k, v]) => (
            <div key={k} className="border-e border-line px-4 py-3 last:border-e-0">
              <dt className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
                {t(`facts.${k}.k`)}
              </dt>
              <dd className="m-0 font-display text-[22px] font-bold" data-testid={`fact-${k}`}>
                {v}
              </dd>
              <span className="text-[11.5px] text-muted">{t(`facts.${k}.text`)}</span>
            </div>
          ))}
        </dl>

        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label={t("tabsAria")} className="flex gap-1.5">
            {TABS.map((k) => (
              <button
                key={k}
                type="button"
                aria-pressed={tab === k}
                onClick={() => setTab(k)}
                className={cn(
                  "h-9 rounded-full border px-3 text-[13px] font-bold",
                  tab === k
                    ? "border-text bg-text text-bg"
                    : "border-line bg-transparent text-text",
                )}
              >
                {t(`tabs.${k}`)}
                {count(k) !== null ? (
                  <span className="ms-1.5 font-mono text-[11px] opacity-70">{count(k)}</span>
                ) : null}
              </button>
            ))}
          </div>
          <span className="flex-1" />
          <label className="flex h-9 min-w-56 items-center gap-2 rounded-md border border-line bg-panel px-3">
            <Icon name="search" size={14} className="text-muted" />
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              maxLength={80}
              placeholder={t("searchPh")}
              aria-label={t("searchPh")}
              className="h-full flex-1 border-0 bg-transparent text-[13.5px] text-text outline-none"
              data-testid="orders-search"
            />
          </label>
        </div>

        {rows === null ? null : rows.length === 0 ? (
          <div
            className="rounded-lg border border-dashed border-line p-6 text-center"
            data-testid="orders-empty"
            data-guide="orders"
          >
            <p className="m-0 font-bold">{t("empty.title")}</p>
            <p className="m-0 mt-1 text-[13.5px] text-muted">{t("empty.text")}</p>
          </div>
        ) : (
          <div className="flex flex-col gap-4" data-guide="orders">
            {sections.map(([g, list]) => {
              if (list.length === 0) return null;
              return (
                <section key={g} aria-labelledby={`g-${g}`}>
                  <div className="mb-2 flex items-center gap-3">
                    <h2
                      id={`g-${g}`}
                      className={cn(
                        "m-0 font-mono text-[11px] tracking-[0.12em] uppercase",
                        g === "toYou" ? "text-red" : "text-muted",
                      )}
                    >
                      {t(`groups.${g}`, { n: list.length })}
                    </h2>
                    <span aria-hidden className="h-px flex-1 bg-line" />
                    <span className="text-[11.5px] text-muted">{t(`hint.${g}`)}</span>
                  </div>
                  <ul className="m-0 flex list-none flex-col gap-3 p-0">
                    {list.map((o) => (
                      <li key={o.id}>
                        <OrderLabel
                          o={o}
                          group={g}
                          like={like(o)}
                          onChanged={() => setRound((n) => n + 1)}
                        />
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
        {list && list.rows.length ? (
          <LoadMore
            pagination={{
              hasMore: list.more,
              loadingMore,
              error: null,
              status: "ready",
              loadMore,
            }}
            label={t("more")}
            data-testid="orders-more"
          />
        ) : null}
      </div>
    </AppPage>
  );
}

/** One order as a parcel label (biggest for "à vous", one calm line when finished). */
function OrderLabel({
  o,
  group,
  like,
  onChanged,
}: {
  o: MyOrderRow;
  group: Group;
  like: { status: string; received: boolean; nextAction: string | null };
  onChanged: () => void;
}) {
  const t = useTranslations("orders");
  const errors = useTranslations("errors.codes");
  const locale = useLocale();
  const format = useFormatter();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const sentence = sentenceOf(like);
  const answerReceived = async () => {
    setBusy(true);
    await received(o.id).catch(() => undefined);
    setBusy(false);
    onChanged();
  };
  // "Confirmer ma commande": an order a store typed for this number
  const confirm = async () => {
    setBusy(true);
    setFailed(null);
    try {
      await confirmMine(o.id);
      onChanged();
    } catch (e) {
      setFailed(
        e instanceof ApiError && errors.has(e.code as never)
          ? errors(e.code as never)
          : t("quick.failed"),
      );
    } finally {
      setBusy(false);
    }
  };
  const status = o.last_event ? (o.status_name as Record<string, string>)[locale] : null;
  if (group === "done")
    return (
      <Link
        href={orderHref(o.id)}
        className="flex items-center gap-3 rounded-lg border border-line bg-panel px-4 py-2.5 text-text no-underline"
        data-testid="order-row"
      >
        <span className="size-9 overflow-hidden rounded-md">
          <ProductPhoto
            url={o.lines_summary?.photo?.thumb_url}
            seed={o.id}
            category={null}
            className="size-full"
          />
        </span>
        <span className="min-w-0 flex-1 text-[13px]">
          <strong className="block truncate">{o.lines_summary?.first_name ?? o.reference}</strong>
          <span className="text-muted">
            {o.store?.name} · {t(`sentence.${sentence}`)}
          </span>
        </span>
        <span className="font-mono text-[12.5px]">
          {formatDinars(o.total, locale)} {t("dt")}
        </span>
      </Link>
    );
  return (
    <article
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_150px] overflow-hidden rounded-xl border bg-panel max-[640px]:grid-cols-1",
        group === "toYou" ? "border-red/60" : "border-line",
      )}
      data-testid="order-row"
    >
      <div className="flex flex-col gap-3 p-4">
        <div className="flex items-start gap-3">
          <span className="size-16 shrink-0 overflow-hidden rounded-md">
            <ProductPhoto
              url={o.lines_summary?.photo?.thumb_url}
              seed={o.id}
              category={null}
              className="size-full"
            />
          </span>
          <div className="min-w-0 flex-1">
            <p className="m-0 font-mono text-[11px] text-muted">
              <strong className="font-sans text-[12.5px] text-text">{o.store?.name}</strong> ·{" "}
              {o.reference} ·{" "}
              {t("placedOn", {
                date: format.dateTime(new Date(o.created_at), {
                  weekday: "short",
                  day: "2-digit",
                  month: "2-digit",
                }),
              })}
            </p>
            <Link
              href={orderHref(o.id)}
              className="block font-display text-[18px] font-bold text-text no-underline"
            >
              {t(`sentence.${sentence}`)}
            </Link>
            <p className="m-0 text-[12.5px] text-muted">
              {o.lines_summary?.first_name}
              {(o.lines_summary?.count ?? 1) > 1 ? ` + ${(o.lines_summary?.count ?? 1) - 1}` : ""}
            </p>
          </div>
        </div>
        <RouteLine order={like} />
        {o.last_message ? (
          <Link
            href={orderHref(o.id)}
            className="flex items-center gap-2 rounded-md border border-line px-3 py-2 text-[12.5px] text-text no-underline"
            data-testid="order-last-message"
          >
            <Icon name="chat" size={14} className="text-muted" />
            <span className="min-w-0 flex-1 truncate">
              <span className="text-muted">
                {o.last_message.mine ? t("lastMine") : t("lastTheirs")}
              </span>{" "}
              {o.last_message.preview}
            </span>
            {o.unread ? (
              <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-red px-1.5 font-mono text-[10.5px] font-bold text-on-red">
                {o.unread}
              </span>
            ) : null}
          </Link>
        ) : null}
        {o.last_event && status && ["shipped", "delivered"].includes(o.status) ? (
          <div
            className="flex items-start gap-2 rounded-md border border-line px-3 py-2"
            data-testid="order-track"
          >
            <Icon name="truck" size={14} className="mt-0.5 text-muted" />
            <span className="min-w-0 text-[12.5px]">
              <span className="block font-mono text-[10px] tracking-[0.12em] text-muted uppercase">
                {t("track")}
              </span>
              <strong className="block">{status}</strong>
              <span className="font-mono text-[11px] text-muted">
                {format.dateTime(new Date(o.last_event.at), {
                  weekday: "short",
                  day: "2-digit",
                  month: "2-digit",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                {o.delivery_company ? ` · ${o.delivery_company}` : ""}
              </span>
            </span>
          </div>
        ) : null}
        {o.next_action === "confirm" ? (
          <p className="m-0 text-[12.5px] leading-normal text-muted">{t("quick.confirmNote")}</p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          {o.next_action === "confirm" ? (
            <button
              type="button"
              disabled={busy}
              onClick={() => void confirm()}
              className="inline-flex h-9 items-center rounded-md border-0 bg-red px-3 text-[13px] font-bold text-on-red disabled:opacity-60"
              data-testid="quick-confirm"
            >
              {t("quick.confirm")}
            </button>
          ) : o.next_action === "answer_received" ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void answerReceived()}
                className="inline-flex h-9 items-center rounded-md border border-text bg-text px-3 text-[13px] font-bold text-bg disabled:opacity-60"
                data-testid="quick-received"
              >
                {t("quick.yes")}
              </button>
              <Link
                href={orderHref(o.id)}
                className="inline-flex h-9 items-center gap-1.5 rounded-md border border-line px-3 text-[13px] font-bold text-text no-underline"
              >
                <Icon name="alert" size={13} />
                {t("quick.no")}
              </Link>
            </>
          ) : owes(like) ? (
            <Link
              href={orderHref(o.id)}
              className="inline-flex h-9 items-center rounded-md bg-red px-3 text-[13px] font-bold text-on-red no-underline"
            >
              {t(`next.${o.next_action as "answer_received"}`)}
            </Link>
          ) : null}
          <span className="flex-1" />
          <Link href={orderHref(o.id)} className="text-[13px] font-bold text-text no-underline">
            {t("open")} ›
          </Link>
        </div>
        {failed ? (
          <p className="m-0 text-[12.5px] text-red-text" role="alert">
            {failed}
          </p>
        ) : null}
      </div>
      <div className="flex flex-col gap-3 border-s border-dashed border-line-hi p-4 max-[640px]:border-s-0 max-[640px]:border-t">
        <DayStub
          iso={o.expected_on}
          label={t(`stub.${sentence === "delivered" ? "delivered" : "expected"}`)}
        />
        <span className="font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">
          {t("toCourier")}
        </span>
        <PriceTag amount={formatDinars(o.total, locale)} unit={t("dt")} size="sm" />
        {o.tracking_number ? (
          <span className="font-mono text-[11px] text-muted">{o.tracking_number}</span>
        ) : null}
      </div>
    </article>
  );
}
